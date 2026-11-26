import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateSupportPackage,
  evaluateContractorRisk,
  evaluateProjectShields,
} from './domain-rules.mjs';

export const STAGES = [
  { id: 'basvuru', label: '1. Başvuru & Ön İnceleme', short: 'Başvuru' },
  { id: 'risk_tespiti', label: '2. Riskli Yapı & Karot Analizi', short: 'Risk Tespiti' },
  { id: 'kesinlesme', label: '3. Tapu Şerhi & Tebligat', short: 'Tapu Şerhi' },
  { id: 'uzlasma', label: '4. Hak Sahipliği & %50+1 Uzlaşma', short: 'Uzlaşma' },
  { id: 'tahliye', label: '5. Tahliye & Altyapı Kesimi', short: 'Tahliye' },
  { id: 'yikim', label: '6. Yıkım & Enkaz Kaldırma', short: 'Yıkım' },
  { id: 'proje_ruhsat', label: '7. Yeni Proje & Yapı Ruhsatı', short: 'Proje & Ruhsat' },
  { id: 'insaat', label: '8. İnşaat & Hakediş Takibi', short: 'İnşaat' },
  { id: 'iskan_teslim', label: '9. İskan & Anahtar Teslim', short: 'İskan & Teslim' },
];

export const STAGE_IDS = STAGES.map((s) => s.id);
export const POST_EVAC_STAGES = new Set(['yikim', 'proje_ruhsat', 'insaat', 'iskan_teslim']);

export const DISTRICTS = [
  'Kadıköy',
  'Bakırköy',
  'Bahçelievler',
  'Avcılar',
  'Fatih',
  'Beşiktaş',
  'Üsküdar',
  'Maltepe',
  'Zeytinburnu',
];

const DISTRICT_COORDS = {
  Kadıköy: { lat: 40.9648, lng: 29.0762 },
  Bakırköy: { lat: 40.9808, lng: 28.8732 },
  Bahçelievler: { lat: 41.0014, lng: 28.8548 },
  Avcılar: { lat: 40.9794, lng: 28.7218 },
  Fatih: { lat: 41.0091, lng: 28.9522 },
  Beşiktaş: { lat: 41.0504, lng: 29.0061 },
  Üsküdar: { lat: 41.0118, lng: 29.0378 },
  Maltepe: { lat: 40.9278, lng: 29.1489 },
  Zeytinburnu: { lat: 40.9942, lng: 28.9022 },
};

export const GUARDRAIL_ERROR_MSG =
  '6306 Sayılı Kanun güvenlik kuralı: Elektrik, su, doğalgaz kesimi ve asbest raporu onaylanmadan Yıkım veya sonraki aşamalara geçilemez.';

class ValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = statusCode;
  }
}

function nowIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function nowIsoTimestamp() {
  return new Date().toISOString().slice(0, 16).replace('T', ' ');
}

function ensureV2Schema(sqlite) {
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const cols = sqlite.prepare('PRAGMA table_info(projects)').all();
  const hasV2 = cols.some((c) => c.name === 'district') && cols.some((c) => c.name === 'lat');

  if (cols.length > 0 && !hasV2) {
    sqlite.exec(`
      PRAGMA foreign_keys = OFF;
      DROP TABLE IF EXISTS activity_logs;
      DROP TABLE IF EXISTS inspections;
      DROP TABLE IF EXISTS owners;
      DROP TABLE IF EXISTS projects;
      DROP TABLE IF EXISTS contractors;
      PRAGMA foreign_keys = ON;
    `);
  }

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS contractors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      vkn TEXT NOT NULL,
      yambis_group TEXT NOT NULL,
      guarantee_type TEXT NOT NULL DEFAULT 'Banka Teminat Mektubu',
      guarantee_pct REAL NOT NULL DEFAULT 6.0,
      has_bts INTEGER NOT NULL DEFAULT 0,
      external_active_sqm REAL NOT NULL DEFAULT 0,
      avg_delay_months REAL NOT NULL DEFAULT 0,
      completed_projects INTEGER NOT NULL DEFAULT 0,
      phone TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      district TEXT NOT NULL,
      mahalle TEXT NOT NULL,
      ada TEXT NOT NULL,
      parsel TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      parcel_area_sqm REAL NOT NULL DEFAULT 540,
      construct_year INTEGER NOT NULL,
      old_floors INTEGER NOT NULL DEFAULT 5,
      new_floors INTEGER NOT NULL DEFAULT 6,
      concrete_grade TEXT NOT NULL DEFAULT 'C12',
      soil_class TEXT NOT NULL DEFAULT 'ZC',
      pera_grade TEXT NOT NULL DEFAULT 'D',
      risk_level TEXT NOT NULL,
      risk_score INTEGER NOT NULL DEFAULT 75,
      zone_type TEXT NOT NULL DEFAULT 'riskli_yapi',
      unit_count INTEGER NOT NULL,
      commercial_count INTEGER NOT NULL DEFAULT 0,
      resident_count INTEGER NOT NULL,
      old_avg_net_sqm REAL NOT NULL DEFAULT 105,
      new_avg_net_sqm REAL NOT NULL DEFAULT 82,
      new_total_sqm REAL NOT NULL DEFAULT 2200,
      contract_model TEXT NOT NULL DEFAULT 'Yarısı Bizden + Malik Özkaynak',
      estimated_unit_cost_tl INTEGER NOT NULL DEFAULT 3800000,
      estimated_total_budget_tl INTEGER NOT NULL DEFAULT 48000000,
      underground_cost_tl INTEGER NOT NULL DEFAULT 10500000,
      mansard_status TEXT NOT NULL DEFAULT 'YOK',
      has_setback_floor INTEGER NOT NULL DEFAULT 1,
      stage TEXT NOT NULL,
      hakedis_stage TEXT NOT NULL DEFAULT 'ruhsat',
      hakedis_wait_days INTEGER NOT NULL DEFAULT 0,
      elec_cut INTEGER NOT NULL DEFAULT 0,
      water_cut INTEGER NOT NULL DEFAULT 0,
      gas_cut INTEGER NOT NULL DEFAULT 0,
      asbestos_cleared INTEGER NOT NULL DEFAULT 0,
      evac_complete INTEGER NOT NULL DEFAULT 0,
      construction_pct INTEGER NOT NULL DEFAULT 0,
      contractor_id INTEGER REFERENCES contractors(id),
      contractor TEXT NOT NULL DEFAULT '',
      trafo_request_sqm REAL NOT NULL DEFAULT 0,
      aykome_ban INTEGER NOT NULL DEFAULT 0,
      neighbor_pre_evidence_ok INTEGER NOT NULL DEFAULT 0,
      neighbor_anchor_ok INTEGER NOT NULL DEFAULT 0,
      upfront_deed_flag INTEGER NOT NULL DEFAULT 0,
      blanket_poa_flag INTEGER NOT NULL DEFAULT 0,
      post_evac_hookup_flag INTEGER NOT NULL DEFAULT 0,
      days_stalled INTEGER NOT NULL DEFAULT 0,
      deadline_date TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS owners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      tc_masked TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL,
      unit_type TEXT NOT NULL DEFAULT 'konut',
      unit_order INTEGER NOT NULL DEFAULT 1,
      occupant_type TEXT NOT NULL DEFAULT 'MALIK',
      unit_label TEXT NOT NULL,
      old_net_sqm REAL NOT NULL DEFAULT 105,
      new_net_sqm REAL NOT NULL DEFAULT 82,
      share_num REAL NOT NULL DEFAULT 0,
      share_den REAL NOT NULL DEFAULT 1000,
      spk_value_share_pct REAL NOT NULL DEFAULT 0,
      is_retiree INTEGER NOT NULL DEFAULT 0,
      income_bracket TEXT NOT NULL DEFAULT 'STANDARD',
      consensus_status TEXT NOT NULL,
      evacuated INTEGER NOT NULL DEFAULT 0,
      support_choice TEXT NOT NULL DEFAULT 'YARISI_BIZDEN',
      rent_aid_status TEXT NOT NULL DEFAULT 'basvurulmadi',
      monthly_aid_tl INTEGER NOT NULL DEFAULT 8000,
      paid_installment_pct INTEGER NOT NULL DEFAULT 0,
      in_default INTEGER NOT NULL DEFAULT 0,
      sukna_requested INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      inspection_type TEXT NOT NULL,
      inspector TEXT NOT NULL,
      result_status TEXT NOT NULL,
      summary TEXT NOT NULL,
      inspected_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      actor TEXT NOT NULL,
      action_text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function seedIfEmpty(sqlite) {
  const row = sqlite.prepare('SELECT COUNT(*) AS cnt FROM projects').get();
  if (row.cnt > 0) return;

  const contractors = [
    {
      name: 'Belediye İştiraki KENTAŞ A.Ş.',
      vkn: '5410098211',
      yambis_group: 'A',
      guarantee_type: 'Kamu İştiraki Garantörlüğü',
      guarantee_pct: 10,
      has_bts: 1,
      external_active_sqm: 18500,
      avg_delay_months: 1.5,
      completed_projects: 28,
      phone: '0212 444 0 340',
    },
    {
      name: 'Anadolu Kentsel İnşaat A.Ş.',
      vkn: '0680412990',
      yambis_group: 'F',
      guarantee_type: 'Banka Teminat Mektubu',
      guarantee_pct: 6,
      has_bts: 1,
      external_active_sqm: 4200,
      avg_delay_months: 3.0,
      completed_projects: 11,
      phone: '0216 385 12 00',
    },
    {
      name: 'Marmara Dönüşüm Yapı Ltd.',
      vkn: '6120884319',
      yambis_group: 'D',
      guarantee_type: 'Banka Teminat Mektubu',
      guarantee_pct: 6,
      has_bts: 0,
      external_active_sqm: 14000,
      avg_delay_months: 4.5,
      completed_projects: 16,
      phone: '0212 572 44 10',
    },
    {
      name: 'Boğaziçi Pratik Yapı (H Grubu)',
      vkn: '1790553201',
      yambis_group: 'H',
      guarantee_type: 'Banka Teminat Mektubu',
      guarantee_pct: 6,
      has_bts: 0,
      external_active_sqm: 3600,
      avg_delay_months: 11.0,
      completed_projects: 1,
      phone: '0212 640 99 81',
    },
  ];

  const insContractor = sqlite.prepare(`
    INSERT INTO contractors (
      name, vkn, yambis_group, guarantee_type, guarantee_pct, has_bts,
      external_active_sqm, avg_delay_months, completed_projects, phone
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const cIds = [];
  for (const c of contractors) {
    const r = insContractor.run(
      c.name, c.vkn, c.yambis_group, c.guarantee_type, c.guarantee_pct, c.has_bts,
      c.external_active_sqm, c.avg_delay_months, c.completed_projects, c.phone
    );
    cIds.push(Number(r.lastInsertRowid));
  }
  const [cKentas, cAnadolu, cMarmara, cPratikH] = cIds;

  const projects = [
    {
      code: 'KD-2026-101',
      name: 'Çınar Apartmanı (Suadiye)',
      district: 'Kadıköy',
      mahalle: 'Suadiye Mah.',
      ada: '1245',
      parsel: '8',
      address: 'Bağdat Cad. Ayşeçavuş Sok. No: 18, Kadıköy',
      lat: 40.9612,
      lng: 29.0846,
      parcel_area_sqm: 640,
      construct_year: 1984,
      old_floors: 6,
      new_floors: 7,
      concrete_grade: 'C10',
      soil_class: 'ZD',
      pera_grade: 'E',
      risk_level: 'cok_yuksek',
      risk_score: 92,
      zone_type: 'riskli_yapi',
      unit_count: 16,
      commercial_count: 2,
      resident_count: 46,
      old_avg_net_sqm: 112,
      new_avg_net_sqm: 86,
      new_total_sqm: 2350,
      contract_model: 'Fark Ödemeli Kat Karşılığı',
      estimated_unit_cost_tl: 4400000,
      estimated_total_budget_tl: 94000000,
      underground_cost_tl: 19500000,
      mansard_status: 'IPTAL_RISKI',
      has_setback_floor: 1,
      stage: 'uzlasma',
      hakedis_stage: 'ruhsat',
      hakedis_wait_days: 0,
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 0,
      construction_pct: 0,
      contractor_id: cAnadolu,
      contractor: 'Anadolu Kentsel İnşaat A.Ş.',
      trafo_request_sqm: 15,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 1,
      neighbor_anchor_ok: 0,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 24,
      deadline_date: '2026-12-10',
      notes: 'Salt çoğunluk (%50+1) için son 1 pay kaldı. 25.02.2026 Çatı Plan Notu iptali ve BEDAŞ 15 m² trafo yeri talebi nedeniyle revize paylaşım görüşülüyor.',
      updated_at: '2026-11-25 14:20',
    },
    {
      code: 'KD-2026-102',
      name: 'Zuhuratbaba Konutları A-B Blok',
      district: 'Bakırköy',
      mahalle: 'Zuhuratbaba Mah.',
      ada: '148',
      parsel: '14',
      address: 'İncirli Cad. Şükran Çiftliği Sok. No: 12, Bakırköy',
      lat: 40.9854,
      lng: 28.8705,
      parcel_area_sqm: 820,
      construct_year: 1979,
      old_floors: 5,
      new_floors: 6,
      concrete_grade: 'C10',
      soil_class: 'ZE',
      pera_grade: 'E',
      risk_level: 'cok_yuksek',
      risk_score: 95,
      zone_type: 'riskli_yapi',
      unit_count: 20,
      commercial_count: 3,
      resident_count: 58,
      old_avg_net_sqm: 105,
      new_avg_net_sqm: 80,
      new_total_sqm: 2800,
      contract_model: 'Yarısı Bizden + Malik Özkaynak',
      estimated_unit_cost_tl: 3900000,
      estimated_total_budget_tl: 98000000,
      underground_cost_tl: 28500000,
      mansard_status: 'KAZANILMIS_HAK',
      has_setback_floor: 1,
      stage: 'tahliye',
      hakedis_stage: 'ruhsat',
      hakedis_wait_days: 0,
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 0,
      asbestos_cleared: 1,
      evac_complete: 0,
      construction_pct: 0,
      contractor_id: cMarmara,
      contractor: 'Marmara Dönüşüm Yapı Ltd.',
      trafo_request_sqm: 0,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 1,
      neighbor_anchor_ok: 1,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 38,
      deadline_date: '2026-12-02',
      notes: 'Elektrik ve su kesildi, asbest söküm onaylandı; İGDAŞ doğalgaz mühürleme ve B Blok kiracısının 90 günlük tahliye süresi bekleniyor.',
      updated_at: '2026-11-26 10:15',
    },
    {
      code: 'KD-2026-103',
      name: 'Şirinevler Palmiye Apartmanı',
      district: 'Bahçelievler',
      mahalle: 'Şirinevler Mah.',
      ada: '204',
      parsel: '3',
      address: 'Mahmutbey Cad. 4. Sok. No: 9, Bahçelievler',
      lat: 40.9968,
      lng: 28.8471,
      parcel_area_sqm: 410,
      construct_year: 1986,
      old_floors: 5,
      new_floors: 5,
      concrete_grade: 'C12',
      soil_class: 'ZD',
      pera_grade: 'D',
      risk_level: 'yuksek',
      risk_score: 84,
      zone_type: 'riskli_yapi',
      unit_count: 14,
      commercial_count: 2,
      resident_count: 42,
      old_avg_net_sqm: 95,
      new_avg_net_sqm: 72,
      new_total_sqm: 1850,
      contract_model: 'Yarısı Bizden + Malik Özkaynak',
      estimated_unit_cost_tl: 3400000,
      estimated_total_budget_tl: 62000000,
      underground_cost_tl: 14000000,
      mansard_status: 'IPTAL_RISKI',
      has_setback_floor: 0,
      stage: 'insaat',
      hakedis_stage: 'subasman',
      hakedis_wait_days: 52,
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 22,
      contractor_id: cPratikH,
      contractor: 'Boğaziçi Pratik Yapı (H Grubu)',
      trafo_request_sqm: 0,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 0,
      neighbor_anchor_ok: 0,
      upfront_deed_flag: 1,
      blanket_poa_flag: 1,
      post_evac_hookup_flag: 0,
      days_stalled: 132,
      deadline_date: '2026-12-05',
      notes: 'KRİTİK UYARI: H Grubu müteahhit kapasite aşımı ve 132 gündür durmuş şantiye (hayalet şantiye riski). Peşin tapu ve geniş vekalet bayrağı açık!',
      updated_at: '2026-11-26 09:00',
    },
    {
      code: 'KD-2026-104',
      name: 'Göztepe Lalezar Sitesi',
      district: 'Kadıköy',
      mahalle: 'Göztepe Mah.',
      ada: '1392',
      parsel: '21',
      address: 'Tütüncü Mehmet Efendi Cad. No: 64, Kadıköy',
      lat: 40.9749,
      lng: 29.0621,
      parcel_area_sqm: 1350,
      construct_year: 1982,
      old_floors: 8,
      new_floors: 9,
      concrete_grade: 'C12',
      soil_class: 'ZD',
      pera_grade: 'E',
      risk_level: 'cok_yuksek',
      risk_score: 90,
      zone_type: 'riskli_yapi',
      unit_count: 32,
      commercial_count: 2,
      resident_count: 92,
      old_avg_net_sqm: 120,
      new_avg_net_sqm: 94,
      new_total_sqm: 4950,
      contract_model: 'Maliyet + %18 Kâr',
      estimated_unit_cost_tl: 5200000,
      estimated_total_budget_tl: 198000000,
      underground_cost_tl: 39000000,
      mansard_status: 'KAZANILMIS_HAK',
      has_setback_floor: 1,
      stage: 'insaat',
      hakedis_stage: 'kaba',
      hakedis_wait_days: 18,
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 68,
      contractor_id: cKentas,
      contractor: 'Belediye İştiraki KENTAŞ A.Ş.',
      trafo_request_sqm: 18,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 1,
      neighbor_anchor_ok: 1,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 0,
      deadline_date: '2027-04-30',
      notes: 'Kaba inşaat tamamlandı, %60 kaba inşaat hakedişi onaylandı. 2. dilim ödemesi serbest bırakıldı.',
      updated_at: '2026-11-25 17:10',
    },
    {
      code: 'KD-2026-105',
      name: 'Avcılar Sahil Güneş Apartmanı',
      district: 'Avcılar',
      mahalle: 'Merkez Mah.',
      ada: '311',
      parsel: '6',
      address: 'Marmara Cad. No: 31, Avcılar',
      lat: 40.9765,
      lng: 28.7248,
      parcel_area_sqm: 480,
      construct_year: 1989,
      old_floors: 5,
      new_floors: 6,
      concrete_grade: 'C10',
      soil_class: 'ZE',
      pera_grade: 'E',
      risk_level: 'cok_yuksek',
      risk_score: 94,
      zone_type: 'ibb_riskli_rezerv',
      unit_count: 15,
      commercial_count: 2,
      resident_count: 43,
      old_avg_net_sqm: 98,
      new_avg_net_sqm: 79,
      new_total_sqm: 1920,
      contract_model: 'İstanbul Yenileniyor (KİPTAŞ)',
      estimated_unit_cost_tl: 3600000,
      estimated_total_budget_tl: 68000000,
      underground_cost_tl: 22500000,
      mansard_status: 'IPTAL_RISKI',
      has_setback_floor: 1,
      stage: 'proje_ruhsat',
      hakedis_stage: 'ruhsat',
      hakedis_wait_days: 14,
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 0,
      contractor_id: cKentas,
      contractor: 'Belediye İştiraki KENTAŞ A.Ş.',
      trafo_request_sqm: 0,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 1,
      neighbor_anchor_ok: 1,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 21,
      deadline_date: '2027-01-15',
      notes: 'ZE alüvyon zemin üzerinde jet-grout zemin iyileştirme projesi onaylandı. Bölge otopark bedeli %25 peşinatı yatırılıyor.',
      updated_at: '2026-11-24 16:40',
    },
    {
      code: 'KD-2026-106',
      name: 'Aksaray Tarihi Yarımada Apartmanı',
      district: 'Fatih',
      mahalle: 'Aksaray Mah.',
      ada: '842',
      parsel: '19',
      address: 'Turgut Özal Millet Cad. Yan Sok. No: 14, Fatih',
      lat: 41.0085,
      lng: 28.9472,
      parcel_area_sqm: 360,
      construct_year: 1976,
      old_floors: 5,
      new_floors: 5,
      concrete_grade: 'C10',
      soil_class: 'ZD',
      pera_grade: 'E',
      risk_level: 'cok_yuksek',
      risk_score: 91,
      zone_type: 'riskli_yapi',
      unit_count: 10,
      commercial_count: 2,
      resident_count: 28,
      old_avg_net_sqm: 88,
      new_avg_net_sqm: 70,
      new_total_sqm: 1250,
      contract_model: 'Yarısı Bizden + Malik Özkaynak',
      estimated_unit_cost_tl: 3500000,
      estimated_total_budget_tl: 44000000,
      underground_cost_tl: 11000000,
      mansard_status: 'YOK',
      has_setback_floor: 0,
      stage: 'tahliye',
      hakedis_stage: 'ruhsat',
      hakedis_wait_days: 0,
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 1,
      construction_pct: 0,
      contractor_id: cPratikH,
      contractor: 'Boğaziçi Pratik Yapı (H Grubu)',
      trafo_request_sqm: 0,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 0,
      neighbor_anchor_ok: 0,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 1,
      days_stalled: 215,
      deadline_date: '2026-11-28',
      notes: 'KAROT SUİSTİMALİ ŞÜPHESİ: Kiracılar 215 gün önce tahliye edildi ancak yıkım yapılmadı ve Daire 3 üzerinde yeni İSKİ/elektrik abonelik hareketi tespit edildi!',
      updated_at: '2026-11-26 11:00',
    },
    {
      code: 'KD-2026-107',
      name: 'Dikilitaş Sıra Evler 2. Ada',
      district: 'Beşiktaş',
      mahalle: 'Dikilitaş Mah.',
      ada: '603',
      parsel: '15',
      address: 'Emirhan Cad. No: 41, Beşiktaş',
      lat: 41.0518,
      lng: 29.0029,
      parcel_area_sqm: 520,
      construct_year: 1983,
      old_floors: 5,
      new_floors: 6,
      concrete_grade: 'C12',
      soil_class: 'ZC',
      pera_grade: 'D',
      risk_level: 'yuksek',
      risk_score: 86,
      zone_type: 'riskli_yapi',
      unit_count: 14,
      commercial_count: 1,
      resident_count: 38,
      old_avg_net_sqm: 102,
      new_avg_net_sqm: 78,
      new_total_sqm: 1980,
      contract_model: 'Fark Ödemeli Kat Karşılığı',
      estimated_unit_cost_tl: 4900000,
      estimated_total_budget_tl: 96000000,
      underground_cost_tl: 16500000,
      mansard_status: 'KAZANILMIS_HAK',
      has_setback_floor: 1,
      stage: 'tahliye',
      hakedis_stage: 'ruhsat',
      hakedis_wait_days: 0,
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 0,
      contractor_id: cAnadolu,
      contractor: 'Anadolu Kentsel İnşaat A.Ş.',
      trafo_request_sqm: 0,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 1,
      neighbor_anchor_ok: 1,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 12,
      deadline_date: '2026-12-08',
      notes: 'Elektrik, su, doğalgaz kesimleri ve asbest raporu tamamlandı. Y1 yetkili yıkım ruhsatı onayına hazır.',
      updated_at: '2026-11-25 18:20',
    },
    {
      code: 'KD-2026-108',
      name: 'Acıbadem Kardelen Apartmanı',
      district: 'Üsküdar',
      mahalle: 'Acıbadem Mah.',
      ada: '415',
      parsel: '4',
      address: 'Acıbadem Cad. Çeçen Sok. No: 9, Üsküdar',
      lat: 41.0046,
      lng: 29.0419,
      parcel_area_sqm: 680,
      construct_year: 1991,
      old_floors: 4,
      new_floors: 5,
      concrete_grade: 'C14',
      soil_class: 'ZC',
      pera_grade: 'D',
      risk_level: 'orta',
      risk_score: 68,
      zone_type: 'riskli_yapi',
      unit_count: 10,
      commercial_count: 0,
      resident_count: 29,
      old_avg_net_sqm: 115,
      new_avg_net_sqm: 92,
      new_total_sqm: 1580,
      contract_model: 'Yarısı Bizden + Malik Özkaynak',
      estimated_unit_cost_tl: 3750000,
      estimated_total_budget_tl: 58000000,
      underground_cost_tl: 9500000,
      mansard_status: 'YOK',
      has_setback_floor: 1,
      stage: 'risk_tespiti',
      hakedis_stage: 'ruhsat',
      hakedis_wait_days: 0,
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 0,
      construction_pct: 0,
      contractor_id: cAnadolu,
      contractor: 'Anadolu Kentsel İnşaat A.Ş.',
      trafo_request_sqm: 0,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 0,
      neighbor_anchor_ok: 0,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 10,
      deadline_date: '2026-12-22',
      notes: '12 adet karot örneği alındı; ARAAD sistemine yükleniyor. 15 günlük muhtarlık askı tebligatı hazırlanıyor.',
      updated_at: '2026-11-23 12:15',
    },
    {
      code: 'KD-2026-109',
      name: 'Cevizli Yıldız Rezidans',
      district: 'Maltepe',
      mahalle: 'Cevizli Mah.',
      ada: '528',
      parsel: '9',
      address: 'Tugay Yolu Cad. No: 22, Maltepe',
      lat: 40.9235,
      lng: 29.1525,
      parcel_area_sqm: 1120,
      construct_year: 2026,
      old_floors: 5,
      new_floors: 8,
      concrete_grade: 'C35',
      soil_class: 'ZB',
      pera_grade: 'A',
      risk_level: 'dusk_yeni',
      risk_score: 12,
      zone_type: 'riskli_yapi',
      unit_count: 24,
      commercial_count: 2,
      resident_count: 72,
      old_avg_net_sqm: 95,
      new_avg_net_sqm: 90,
      new_total_sqm: 3400,
      contract_model: 'İstanbul Yenileniyor (KİPTAŞ)',
      estimated_unit_cost_tl: 3600000,
      estimated_total_budget_tl: 118000000,
      underground_cost_tl: 18000000,
      mansard_status: 'KAZANILMIS_HAK',
      has_setback_floor: 1,
      stage: 'iskan_teslim',
      hakedis_stage: 'iskan',
      hakedis_wait_days: 0,
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 100,
      contractor_id: cKentas,
      contractor: 'Belediye İştiraki KENTAŞ A.Ş.',
      trafo_request_sqm: 0,
      aykome_ban: 0,
      neighbor_pre_evidence_ok: 1,
      neighbor_anchor_ok: 1,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 0,
      deadline_date: '2026-11-15',
      notes: '3BSYM CityGML modeli ile kat mülkiyeti ve İskân (Yapı Kullanma İzni) düzenlendi; %10 son hakediş ödendi.',
      updated_at: '2026-11-18 16:00',
    },
    {
      code: 'KD-2026-110',
      name: 'Çırpıcı Güven Sitesi',
      district: 'Zeytinburnu',
      mahalle: 'Çırpıcı Mah.',
      ada: '719',
      parsel: '11',
      address: 'Modabağ Sok. No: 28, Zeytinburnu',
      lat: 40.9961,
      lng: 28.8984,
      parcel_area_sqm: 910,
      construct_year: 1981,
      old_floors: 6,
      new_floors: 7,
      concrete_grade: 'C10',
      soil_class: 'ZE',
      pera_grade: 'E',
      risk_level: 'cok_yuksek',
      risk_score: 93,
      zone_type: 'rezerv_alan',
      unit_count: 22,
      commercial_count: 4,
      resident_count: 64,
      old_avg_net_sqm: 92,
      new_avg_net_sqm: 78,
      new_total_sqm: 3100,
      contract_model: 'Yarısı Bizden + Malik Özkaynak',
      estimated_unit_cost_tl: 3450000,
      estimated_total_budget_tl: 106000000,
      underground_cost_tl: 24000000,
      mansard_status: 'YOK',
      has_setback_floor: 1,
      stage: 'yikim',
      hakedis_stage: 'ruhsat',
      hakedis_wait_days: 0,
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 0,
      contractor_id: cMarmara,
      contractor: 'Marmara Dönüşüm Yapı Ltd.',
      trafo_request_sqm: 12,
      aykome_ban: 1,
      neighbor_pre_evidence_ok: 1,
      neighbor_anchor_ok: 0,
      upfront_deed_flag: 0,
      blanket_poa_flag: 0,
      post_evac_hookup_flag: 0,
      days_stalled: 68,
      deadline_date: '2026-12-14',
      notes: 'Sulu yıkım tamamlanıyor. Komşu parsel ankraj muvafakati henüz alınamadı ve sokakta AYKOME kazı yasağı bayrağı aktif.',
      updated_at: '2026-11-25 13:45',
    },
  ];

  const insProj = sqlite.prepare(`
    INSERT INTO projects (
      code, name, district, mahalle, ada, parsel, address, lat, lng, parcel_area_sqm,
      construct_year, old_floors, new_floors, concrete_grade, soil_class, pera_grade,
      risk_level, risk_score, zone_type, unit_count, commercial_count, resident_count,
      old_avg_net_sqm, new_avg_net_sqm, new_total_sqm, contract_model,
      estimated_unit_cost_tl, estimated_total_budget_tl, underground_cost_tl,
      mansard_status, has_setback_floor, stage, hakedis_stage, hakedis_wait_days,
      elec_cut, water_cut, gas_cut, asbestos_cleared, evac_complete, construction_pct,
      contractor_id, contractor, trafo_request_sqm, aykome_ban,
      neighbor_pre_evidence_ok, neighbor_anchor_ok, upfront_deed_flag, blanket_poa_flag,
      post_evac_hookup_flag, days_stalled, deadline_date, notes, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?
    )
  `);

  const pIdByCode = {};
  for (const p of projects) {
    const r = insProj.run(
      p.code, p.name, p.district, p.mahalle, p.ada, p.parsel, p.address, p.lat, p.lng, p.parcel_area_sqm,
      p.construct_year, p.old_floors, p.new_floors, p.concrete_grade, p.soil_class, p.pera_grade,
      p.risk_level, p.risk_score, p.zone_type, p.unit_count, p.commercial_count, p.resident_count,
      p.old_avg_net_sqm, p.new_avg_net_sqm, p.new_total_sqm, p.contract_model,
      p.estimated_unit_cost_tl, p.estimated_total_budget_tl, p.underground_cost_tl,
      p.mansard_status, p.has_setback_floor, p.stage, p.hakedis_stage, p.hakedis_wait_days,
      p.elec_cut, p.water_cut, p.gas_cut, p.asbestos_cleared, p.evac_complete, p.construction_pct,
      p.contractor_id, p.contractor, p.trafo_request_sqm, p.aykome_ban,
      p.neighbor_pre_evidence_ok, p.neighbor_anchor_ok, p.upfront_deed_flag, p.blanket_poa_flag,
      p.post_evac_hookup_flag, p.days_stalled, p.deadline_date, p.notes, p.updated_at
    );
    pIdByCode[p.code] = Number(r.lastInsertRowid);
  }

  const owners = [
    // KD-2026-101 (Suadiye Çınar Apt) - starts at 47.0% (470/1000) -> toggling Mehmet Aksoy crosses >50%!
    { code: 'KD-2026-101', full_name: 'Ahmet Yılmaz', tc_masked: '284*****912', phone: '0532 411 22 10', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 1 (4. Kat)', old_net_sqm: 112, new_net_sqm: 86, share_num: 220, share_den: 1000, spk_value_share_pct: 20.5, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 0, paid_installment_pct: 20, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-101', full_name: 'Fatma Demir', tc_masked: '193*****408', phone: '0533 782 14 55', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 2 (2. Kat)', old_net_sqm: 112, new_net_sqm: 86, share_num: 250, share_den: 1000, spk_value_share_pct: 24.0, is_retiree: 0, income_bracket: 'MID_3MW', consensus_status: 'kabul', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 0, paid_installment_pct: 15, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-101', full_name: 'Mehmet Aksoy', tc_masked: '412*****631', phone: '0542 309 88 21', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 3 (3. Kat)', old_net_sqm: 112, new_net_sqm: 86, share_num: 200, share_den: 1000, spk_value_share_pct: 19.5, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'gorusuluyor', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'basvurulmadi', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },
    // Zemin Dükkan maliki -> Arsa payı %13 yazılmış ama SPK değer payı %32.5 -> APSE = 19.5% (>15% Kırmızı Alarm!)
    { code: 'KD-2026-101', full_name: 'Zeynep Karahan', tc_masked: '356*****119', phone: '0535 612 47 03', role: 'malik', unit_type: 'isyeri', unit_order: 1, occupant_type: 'KIRACI', unit_label: 'Cadde Dükkan A', old_net_sqm: 140, new_net_sqm: 88, share_num: 130, share_den: 1000, spk_value_share_pct: 32.5, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'itiraz', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'basvurulmadi', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },
    // 65+ Emekli malik -> Sosyal Kalkan adayı
    { code: 'KD-2026-101', full_name: 'Sabriye Yalçın (Emekli)', tc_masked: '118*****704', phone: '0532 601 94 12', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 5 (1. Kat)', old_net_sqm: 105, new_net_sqm: 82, share_num: 200, share_den: 1000, spk_value_share_pct: 17.5, is_retiree: 1, income_bracket: 'LOW_2MW', consensus_status: 'itiraz', evacuated: 0, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8000, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-101', full_name: 'Emre Çelik (Kiracı)', tc_masked: '509*****774', phone: '0555 218 93 40', role: 'kiraci', unit_type: 'konut', unit_order: 1, occupant_type: 'KIRACI', unit_label: 'Daire 4 (Kiracı)', old_net_sqm: 108, new_net_sqm: 82, share_num: 0, share_den: 1000, spk_value_share_pct: 0, is_retiree: 0, income_bracket: 'MID_3MW', consensus_status: 'kabul', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },

    // KD-2026-102 (Bakırköy Zuhuratbaba) - %100 uzlaşma, çoklu mülkiyet örneği (2 daire + 1 dükkan)
    { code: 'KD-2026-102', full_name: 'Hüseyin Öztürk', tc_masked: '147*****520', phone: '0532 901 33 12', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'A Blok D.4 (1. Konut)', old_net_sqm: 105, new_net_sqm: 80, share_num: 350, share_den: 1000, spk_value_share_pct: 34.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'tamamlandi', monthly_aid_tl: 0, paid_installment_pct: 40, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-102', full_name: 'Hüseyin Öztürk (2. Daire)', tc_masked: '147*****520', phone: '0532 901 33 12', role: 'malik', unit_type: 'konut', unit_order: 2, occupant_type: 'KIRACI', unit_label: 'A Blok D.7 (2. Konut)', old_net_sqm: 105, new_net_sqm: 80, share_num: 350, share_den: 1000, spk_value_share_pct: 34.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'tamamlandi', monthly_aid_tl: 0, paid_installment_pct: 40, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-102', full_name: 'Hüseyin Öztürk (Dükkan)', tc_masked: '147*****520', phone: '0532 901 33 12', role: 'malik', unit_type: 'isyeri', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Zemin Dükkan 1', old_net_sqm: 65, new_net_sqm: 54, share_num: 300, share_den: 1000, spk_value_share_pct: 32.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'tamamlandi', monthly_aid_tl: 0, paid_installment_pct: 40, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-102', full_name: 'Burak Yıldırım (Kiracı)', tc_masked: '614*****338', phone: '0538 774 19 06', role: 'kiraci', unit_type: 'konut', unit_order: 1, occupant_type: 'KIRACI', unit_label: 'B Blok D.5 (Kiracı)', old_net_sqm: 100, new_net_sqm: 80, share_num: 0, share_den: 1000, spk_value_share_pct: 0, is_retiree: 0, income_bracket: 'MID_3MW', consensus_status: 'kabul', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },

    // KD-2026-103 (Bahçelievler Şirinevler - H Grubu müteahhit + emekli itirazcı + temerrüt örneği)
    { code: 'KD-2026-103', full_name: 'Kemal Arslan', tc_masked: '182*****990', phone: '0532 553 10 44', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 1', old_net_sqm: 95, new_net_sqm: 72, share_num: 600, share_den: 1000, spk_value_share_pct: 58.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'tamamlandi', monthly_aid_tl: 0, paid_installment_pct: 45, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-103', full_name: 'Hatice Koç (Emekli)', tc_masked: '229*****614', phone: '0533 884 25 17', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 3', old_net_sqm: 95, new_net_sqm: 72, share_num: 200, share_den: 1000, spk_value_share_pct: 21.0, is_retiree: 1, income_bracket: 'LOW_2MW', consensus_status: 'itiraz', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'odeniyor', monthly_aid_tl: 8000, paid_installment_pct: 0, in_default: 1, sukna_requested: 1 },
    { code: 'KD-2026-103', full_name: 'Selçuk Aydın', tc_masked: '445*****307', phone: '0541 290 64 72', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 6', old_net_sqm: 95, new_net_sqm: 72, share_num: 200, share_den: 1000, spk_value_share_pct: 21.0, is_retiree: 0, income_bracket: 'MID_3MW', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'odeniyor', monthly_aid_tl: 8000, paid_installment_pct: 10, in_default: 1, sukna_requested: 0 },

    // KD-2026-104 (Kadıköy Göztepe - KENTAŞ)
    { code: 'KD-2026-104', full_name: 'Nihal Polat', tc_masked: '310*****452', phone: '0532 670 81 19', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 1', old_net_sqm: 120, new_net_sqm: 94, share_num: 550, share_den: 1000, spk_value_share_pct: 55.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'odeniyor', monthly_aid_tl: 8000, paid_installment_pct: 70, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-104', full_name: 'İbrahim Doğan', tc_masked: '574*****128', phone: '0537 319 42 80', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 8', old_net_sqm: 120, new_net_sqm: 94, share_num: 450, share_den: 1000, spk_value_share_pct: 45.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'odeniyor', monthly_aid_tl: 8000, paid_installment_pct: 70, in_default: 0, sukna_requested: 0 },

    // KD-2026-105 (Avcılar Sahil)
    { code: 'KD-2026-105', full_name: 'Serdar Yavuz', tc_masked: '204*****519', phone: '0533 145 77 20', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 2', old_net_sqm: 98, new_net_sqm: 79, share_num: 600, share_den: 1000, spk_value_share_pct: 59.0, is_retiree: 0, income_bracket: 'MID_3MW', consensus_status: 'kabul', evacuated: 1, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'tamamlandi', monthly_aid_tl: 10000, paid_installment_pct: 25, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-105', full_name: 'Gülşen Erdoğan (Emekli)', tc_masked: '387*****640', phone: '0539 501 23 89', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 5', old_net_sqm: 98, new_net_sqm: 79, share_num: 400, share_den: 1000, spk_value_share_pct: 41.0, is_retiree: 1, income_bracket: 'LOW_2MW', consensus_status: 'kabul', evacuated: 1, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'tamamlandi', monthly_aid_tl: 12000, paid_installment_pct: 25, in_default: 0, sukna_requested: 0 },

    // KD-2026-106 (Fatih Aksaray - Karot Suistimali adayı)
    { code: 'KD-2026-106', full_name: 'Derya Aslan', tc_masked: '165*****830', phone: '0532 234 90 15', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'KIRACI', unit_label: 'Daire 3', old_net_sqm: 88, new_net_sqm: 70, share_num: 1000, share_den: 1000, spk_value_share_pct: 100.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'basvurulmadi', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-106', full_name: 'Meral Kılıç (Kiracı)', tc_masked: '637*****502', phone: '0546 389 12 77', role: 'kiraci', unit_type: 'konut', unit_order: 1, occupant_type: 'KIRACI', unit_label: 'Daire 3 (Tahliye Edilen Kiracı)', old_net_sqm: 88, new_net_sqm: 70, share_num: 0, share_den: 1000, spk_value_share_pct: 0, is_retiree: 0, income_bracket: 'LOW_2MW', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'basvurulmadi', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },

    // KD-2026-107 (Beşiktaş Dikilitaş)
    { code: 'KD-2026-107', full_name: 'Bülent Şen', tc_masked: '289*****573', phone: '0533 618 44 92', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 1', old_net_sqm: 102, new_net_sqm: 78, share_num: 550, share_den: 1000, spk_value_share_pct: 55.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'odeniyor', monthly_aid_tl: 8000, paid_installment_pct: 10, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-107', full_name: 'Hülya Korkmaz', tc_masked: '417*****368', phone: '0542 173 95 04', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 4', old_net_sqm: 102, new_net_sqm: 78, share_num: 450, share_den: 1000, spk_value_share_pct: 45.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'tamamlandi', monthly_aid_tl: 0, paid_installment_pct: 10, in_default: 0, sukna_requested: 0 },

    // KD-2026-108 (Üsküdar Acıbadem)
    { code: 'KD-2026-108', full_name: 'Yasemin Tekin', tc_masked: '198*****327', phone: '0533 402 91 60', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 2', old_net_sqm: 115, new_net_sqm: 92, share_num: 500, share_den: 1000, spk_value_share_pct: 50.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'basvurulmadi', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-108', full_name: 'Halil Çetin', tc_masked: '513*****789', phone: '0538 256 14 09', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 5', old_net_sqm: 115, new_net_sqm: 92, share_num: 500, share_den: 1000, spk_value_share_pct: 50.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'gorusuluyor', evacuated: 0, support_choice: 'YARISI_BIZDEN', rent_aid_status: 'basvurulmadi', monthly_aid_tl: 0, paid_installment_pct: 0, in_default: 0, sukna_requested: 0 },

    // KD-2026-109 (Maltepe İskân)
    { code: 'KD-2026-109', full_name: 'Filiz Sönmez', tc_masked: '154*****216', phone: '0532 330 78 41', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 7', old_net_sqm: 95, new_net_sqm: 90, share_num: 1000, share_den: 1000, spk_value_share_pct: 100.0, is_retiree: 0, income_bracket: 'STANDARD', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'tamamlandi', monthly_aid_tl: 8000, paid_installment_pct: 100, in_default: 0, sukna_requested: 0 },

    // KD-2026-110 (Zeytinburnu Çırpıcı)
    { code: 'KD-2026-110', full_name: 'Özgür Demirci', tc_masked: '331*****704', phone: '0532 820 63 15', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 4', old_net_sqm: 92, new_net_sqm: 78, share_num: 550, share_den: 1000, spk_value_share_pct: 55.0, is_retiree: 0, income_bracket: 'MID_3MW', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'odeniyor', monthly_aid_tl: 8000, paid_installment_pct: 20, in_default: 0, sukna_requested: 0 },
    { code: 'KD-2026-110', full_name: 'Metin Koçyiğit', tc_masked: '705*****618', phone: '0544 512 89 30', role: 'malik', unit_type: 'konut', unit_order: 1, occupant_type: 'MALIK', unit_label: 'Daire 9', old_net_sqm: 92, new_net_sqm: 78, share_num: 450, share_den: 1000, spk_value_share_pct: 45.0, is_retiree: 1, income_bracket: 'LOW_2MW', consensus_status: 'kabul', evacuated: 1, support_choice: 'KIRA_YARDIMI', rent_aid_status: 'odeniyor', monthly_aid_tl: 8000, paid_installment_pct: 20, in_default: 0, sukna_requested: 0 },
  ];

  const insOwner = sqlite.prepare(`
    INSERT INTO owners (
      project_id, full_name, tc_masked, phone, role, unit_type, unit_order, occupant_type,
      unit_label, old_net_sqm, new_net_sqm, share_num, share_den, spk_value_share_pct,
      is_retiree, income_bracket, consensus_status, evacuated, support_choice,
      rent_aid_status, monthly_aid_tl, paid_installment_pct, in_default, sukna_requested
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const o of owners) {
    insOwner.run(
      pIdByCode[o.code], o.full_name, o.tc_masked, o.phone, o.role, o.unit_type, o.unit_order, o.occupant_type,
      o.unit_label, o.old_net_sqm, o.new_net_sqm, o.share_num, o.share_den, o.spk_value_share_pct,
      o.is_retiree, o.income_bracket, o.consensus_status, o.evacuated, o.support_choice,
      o.rent_aid_status, o.monthly_aid_tl, o.paid_installment_pct, o.in_default, o.sukna_requested
    );
  }

  const inspections = [
    { code: 'KD-2026-101', type: 'İmar & Çatı Plan Notu İncelemesi', inspector: 'Şehir Plancısı Elif Aydın', result: 'eksik_var', summary: 'İstanbul 14. İdare Mahkemesi (2026/281) Çatı Plan Notu iptali ve BEDAŞ 15 m² trafo talebi nedeniyle avan proje revizyonu gerekiyor.', date: '2026-11-24' },
    { code: 'KD-2026-102', type: 'Tahliye & Altyapı Kontrolü', inspector: 'İnş. Müh. Murat Can', result: 'eksik_var', summary: 'Elektrik ve su sayaçları söküldü, asbest raporu uygun. İGDAŞ gaz mühürleme ve kiracı tahliyesi bekleniyor.', date: '2026-11-26' },
    { code: 'KD-2026-103', type: 'Şantiye İlerleme & Teminat Denetimi', inspector: 'Yapı Kontrol Şefi Tarık Er', result: 'kritik', summary: 'Boğaziçi Pratik Yapı (H Grubu) şantiyede 132 gündür ilerleme kaydetmedi; komşu ön delil tespiti yok ve peşin tapu devri bayrağı açık.', date: '2026-11-25' },
    { code: 'KD-2026-104', type: 'Beton & Donatı Denetimi', inspector: 'Yapı Denetim Müh. Emre Arı', result: 'uygun', summary: 'Kaba inşaat tamamlandı; EBİS 28 günlük C35 beton kırımları uygun. %60 hakediş vizesi verildi.', date: '2026-11-25' },
    { code: 'KD-2026-105', type: 'Zemin İyileştirme & Otopark Kontrolü', inspector: 'Jeoloji Müh. Burcu Akın', result: 'uygun', summary: 'ZE sınıfı alüvyon zemin için jet-grout projesi ve 500 m² altı parsel Bölge Otopark Bedeli %25 peşinatı onaylandı.', date: '2026-11-23' },
    { code: 'KD-2026-106', type: 'Kiracı Tahliye & Abonelik Denetimi', inspector: 'Zabıta & Hukuk Birimi', result: 'kritik', summary: 'Tahliye üzerinden 215 gün geçmesine rağmen yıkım yapılmadı; Daire 3 üzerinde yeni abonelik sinyali (Karot Suistimali şüphesi).', date: '2026-11-26' },
    { code: 'KD-2026-107', type: 'Asbest & Yıkım Güvenliği', inspector: 'İş Güvenliği Uzm. Kerem Doğan', result: 'uygun', summary: 'Elektrik, su, doğalgaz kesimleri ve asbest söküm raporu tamamlandı; Y1 yıkım ruhsatına hazır.', date: '2026-11-25' },
  ];

  const insInsp = sqlite.prepare(`
    INSERT INTO inspections (project_id, inspection_type, inspector, result_status, summary, inspected_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const ins of inspections) {
    insInsp.run(pIdByCode[ins.code], ins.type, ins.inspector, ins.result, ins.summary, ins.date);
  }

  const logs = [
    { code: 'KD-2026-101', actor: 'İmar & Hukuk Masası', text: 'BEDAŞ 15 m² trafo yeri talebi ve Çatı Plan Notu iptal riski dosyaya işlendi.', at: '2026-11-25 14:20' },
    { code: 'KD-2026-102', actor: 'Zabıta & Tahliye Ekibi', text: 'Elektrik ve su kesimleri tamamlandı; doğalgaz mühürleme bekleniyor.', at: '2026-11-26 10:15' },
    { code: 'KD-2026-103', actor: 'YAMBİS Risk Sistemi', text: 'H Grubu müteahhit kapasite aşımı ve 132 günlük hayalet şantiye alarmı tetiklendi.', at: '2026-11-26 09:00' },
    { code: 'KD-2026-106', actor: 'Kiracı Koruma Kalkanı', text: 'Tahliye sonrası yıkılmayan binada yeni abonelik hareketi işaretlendi (TBK m. 355 incelemesi).', at: '2026-11-26 11:00' },
  ];

  const insLog = sqlite.prepare(`
    INSERT INTO activity_logs (project_id, actor, action_text, created_at)
    VALUES (?, ?, ?, ?)
  `);
  for (const l of logs) {
    insLog.run(pIdByCode[l.code], l.actor, l.text, l.at);
  }
}

export function createDatabase(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new DatabaseSync(dbPath);
  ensureV2Schema(sqlite);
  seedIfEmpty(sqlite);

  function computeProjectMetrics(projectRow, ownerRows, contractorRiskMap) {
    const malikRows = ownerRows.filter((o) => o.role === 'malik');
    const kiraciRows = ownerRows.filter((o) => o.role === 'kiraci');

    let totalShare = 0;
    let agreedShare = 0;
    for (const m of malikRows) {
      const den = Number(m.share_den) > 0 ? Number(m.share_den) : 1;
      const ratio = Number(m.share_num) / den;
      totalShare += ratio;
      if (m.consensus_status === 'kabul') {
        agreedShare += ratio;
      }
    }

    const consensus_pct = totalShare > 0 ? Math.round((agreedShare / totalShare) * 1000) / 10 : 0;
    const salt_cogunluk_ok = consensus_pct > 50.0;

    const totalPeople = ownerRows.length;
    const evacuatedCount = ownerRows.filter((o) => Number(o.evacuated) === 1).length;
    const evacuated_units_pct = totalPeople > 0 ? Math.round((evacuatedCount / totalPeople) * 100) : 0;

    const monthly_rent_aid_total_tl = ownerRows
      .filter((o) => o.rent_aid_status === 'odeniyor')
      .reduce((acc, o) => acc + Number(o.monthly_aid_tl || 0), 0);

    const cutoffs_ready =
      Number(projectRow.elec_cut) === 1 &&
      Number(projectRow.water_cut) === 1 &&
      Number(projectRow.gas_cut) === 1 &&
      Number(projectRow.asbestos_cleared) === 1;

    const contractorRisk = projectRow.contractor_id
      ? contractorRiskMap.get(Number(projectRow.contractor_id)) || null
      : null;

    const shields = evaluateProjectShields(projectRow, ownerRows, contractorRisk);

    const defaulted_owner_count = malikRows.filter((o) => Number(o.in_default) === 1).length;

    return {
      ...projectRow,
      malik_count: malikRows.length,
      kiraci_count: kiraciRows.length,
      consensus_pct,
      salt_cogunluk_ok,
      evacuated_units_pct,
      monthly_rent_aid_total_tl,
      cutoffs_ready,
      defaulted_owner_count,
      contractor_yambis_group: contractorRisk?.yambis_group || null,
      contractor_risk_status: contractorRisk?.risk_status || 'uygun',
      shields,
    };
  }

  function listAllWithMetrics() {
    const rawProjects = sqlite.prepare('SELECT * FROM projects ORDER BY id DESC').all();
    const rawContractors = sqlite.prepare('SELECT * FROM contractors ORDER BY id ASC').all();
    const allOwners = sqlite.prepare('SELECT * FROM owners ORDER BY id ASC').all();

    const contractorRisks = rawContractors.map((c) => evaluateContractorRisk(c, rawProjects));
    const contractorRiskMap = new Map(contractorRisks.map((c) => [Number(c.id), c]));

    const ownersByProj = new Map();
    for (const o of allOwners) {
      if (!ownersByProj.has(o.project_id)) ownersByProj.set(o.project_id, []);
      ownersByProj.get(o.project_id).push(o);
    }

    const projects = rawProjects.map((p) =>
      computeProjectMetrics(p, ownersByProj.get(p.id) || [], contractorRiskMap)
    );
    return { projects, contractors: contractorRisks, contractorRiskMap, allOwners };
  }

  function getBootstrap() {
    const { projects, contractors } = listAllWithMetrics();
    const projMap = new Map(projects.map((p) => [p.id, p]));

    const rawOwners = sqlite
      .prepare(`
        SELECT o.*, p.code AS project_code, p.name AS project_name, p.district AS project_district,
               p.mahalle AS project_mahalle, p.stage AS project_stage, p.zone_type AS project_zone_type,
               p.pera_grade AS project_pera_grade, p.estimated_unit_cost_tl AS project_unit_cost_tl
        FROM owners o
        JOIN projects p ON p.id = o.project_id
        ORDER BY o.id ASC
      `)
      .all();

    const owners = rawOwners.map((o) => {
      const pkg = calculateSupportPackage({
        unit_type: o.unit_type,
        unit_order: o.unit_order,
        occupant_type: o.occupant_type,
        program_type: o.support_choice,
        zone_type: o.project_zone_type,
        income_bracket: o.income_bracket,
        is_retiree: Number(o.is_retiree) === 1,
        pera_de: o.project_pera_grade === 'D' || o.project_pera_grade === 'E',
        estimated_unit_cost_tl: o.project_unit_cost_tl,
      });
      return {
        ...o,
        support_summary: pkg,
        project_consensus_pct: projMap.get(o.project_id)?.consensus_pct || 0,
      };
    });

    const inspections = sqlite
      .prepare(`
        SELECT i.*, p.code AS project_code, p.name AS project_name, p.district AS project_district, p.mahalle AS project_mahalle
        FROM inspections i
        JOIN projects p ON p.id = i.project_id
        ORDER BY i.inspected_at DESC, i.id DESC
      `)
      .all();

    const stageCounts = STAGES.map((st) => ({
      ...st,
      count: projects.filter((p) => p.stage === st.id).length,
    }));

    const districtStats = DISTRICTS.map((district) => {
      const subset = projects.filter((p) => p.district === district);
      const totalUnits = subset.reduce((s, p) => s + Number(p.unit_count), 0);
      const highRiskCount = subset.filter(
        (p) => p.risk_level === 'cok_yuksek' || p.risk_level === 'yuksek'
      ).length;
      const avgConsensus =
        subset.length > 0
          ? Math.round((subset.reduce((s, p) => s + p.consensus_pct, 0) / subset.length) * 10) / 10
          : 0;
      const alertCount = subset.filter(
        (p) =>
          p.shields.apse_alert ||
          p.shields.retiree_social_shield ||
          p.shields.karot_abuse_alert ||
          p.shields.ghost_site_level === 'kritik' ||
          Boolean(p.shields.mansard_alert)
      ).length;
      return {
        district,
        project_count: subset.length,
        unit_count: totalUnits,
        high_risk_count: highRiskCount,
        avg_consensus_pct: avgConsensus,
        alert_count: alertCount,
      };
    }).filter((d) => d.project_count > 0);

    const alerts = [];
    for (const p of projects) {
      if (p.shields.karot_abuse_alert) {
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: `${p.district} / ${p.mahalle}`,
          severity: 'kritik',
          title: 'Kiracı "Karot Suistimali" Uyarısı',
          detail: `Tahliye sonrası ${p.days_stalled} gün yıkım yok ve yeni abonelik sinyali tespit edildi (TBK m. 355).`,
          deadline_date: p.deadline_date,
        });
      }
      if (p.shields.ghost_site_level === 'kritik' || p.shields.contractor_overload) {
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: `${p.district} / ${p.mahalle}`,
          severity: 'kritik',
          title: 'Hayalet Şantiye / YAMBİS Kapasite Aşımı',
          detail: `${p.contractor} (${p.contractor_yambis_group} Grubu) — ${p.days_stalled} gün durma / kapasite aşımı.`,
          deadline_date: p.deadline_date,
        });
      }
      if (p.shields.retiree_social_shield) {
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: `${p.district} / ${p.mahalle}`,
          severity: 'uyari',
          title: 'Emekli / Dar Gelirli Sosyal Kalkan Devrede',
          detail: `%50+1 sağlandı ancak ${p.shields.vulnerable_dissenter_count} emekli/dar gelirli malik açık artırma riskinde (Hazine Sükna önerisi).`,
          deadline_date: p.deadline_date,
        });
      }
      if (p.shields.apse_alert) {
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: `${p.district} / ${p.mahalle}`,
          severity: 'uyari',
          title: `Arsa Payı Sapma Endeksi Yüksek (%${p.shields.arse_payi_sapma_max})`,
          detail: 'Yıkım öncesi Arsa Payı Düzeltme Davası (2,5–5 yıl kilitleme) riski!',
          deadline_date: p.deadline_date,
        });
      }
      if (p.shields.mansard_alert) {
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: `${p.district} / ${p.mahalle}`,
          severity: 'uyari',
          title: 'Mansard / Çatı Plan Notu İptal Riski (2026)',
          detail: 'İstanbul 14. İdare Mahkemesi 2026/281 kararı nedeniyle proje revizyonu gerekiyor.',
          deadline_date: p.deadline_date,
        });
      }
      if (p.stage === 'tahliye' && !p.cutoffs_ready) {
        const missing = [];
        if (!p.elec_cut) missing.push('Elektrik');
        if (!p.water_cut) missing.push('Su');
        if (!p.gas_cut) missing.push('Doğalgaz');
        if (!p.asbestos_cleared) missing.push('Asbest');
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: `${p.district} / ${p.mahalle}`,
          severity: 'kritik',
          title: '6306 Tahliye / Altyapı Kesimi Eksik',
          detail: `Yıkım için eksik: ${missing.join(', ')}`,
          deadline_date: p.deadline_date,
        });
      }
    }

    return {
      summary: {
        total_buildings: projects.length,
        total_units: projects.reduce((s, p) => s + Number(p.unit_count), 0),
        total_residents: projects.reduce((s, p) => s + Number(p.resident_count), 0),
        high_risk_buildings: projects.filter(
          (p) => p.risk_level === 'cok_yuksek' || p.risk_level === 'yuksek'
        ).length,
        salt_cogunluk_reached: projects.filter((p) => p.salt_cogunluk_ok).length,
        total_monthly_aid_tl: projects.reduce((s, p) => s + Number(p.monthly_rent_aid_total_tl), 0),
        active_rent_aid_beneficiaries: owners.filter((o) => o.rent_aid_status === 'odeniyor').length,
        completed_projects: projects.filter((p) => p.stage === 'iskan_teslim').length,
        critical_shields_count: alerts.filter((a) => a.severity === 'kritik').length,
      },
      stages: STAGES,
      stageCounts,
      districtStats,
      contractors,
      alerts,
      projects,
      owners,
      inspections,
    };
  }

  function getProjectDetail(id) {
    const { projects, contractorRiskMap } = listAllWithMetrics();
    const project = projects.find((p) => Number(p.id) === Number(id));
    if (!project) return null;

    const owners = sqlite
      .prepare('SELECT * FROM owners WHERE project_id = ? ORDER BY role ASC, id ASC')
      .all(Number(id));
    const inspections = sqlite
      .prepare('SELECT * FROM inspections WHERE project_id = ? ORDER BY inspected_at DESC, id DESC')
      .all(Number(id));
    const logs = sqlite
      .prepare('SELECT * FROM activity_logs WHERE project_id = ? ORDER BY id DESC')
      .all(Number(id));

    const contractor = project.contractor_id
      ? contractorRiskMap.get(Number(project.contractor_id)) || null
      : null;

    return {
      project,
      contractor,
      owners,
      inspections,
      logs,
    };
  }

  function createProject(input) {
    const required = ['name', 'mahalle', 'ada', 'parsel', 'address', 'construct_year', 'unit_count', 'risk_level'];
    for (const field of required) {
      if (input[field] === undefined || input[field] === null || String(input[field]).trim() === '') {
        throw new ValidationError(`Zorunlu alan eksik: ${field}`);
      }
    }

    const stage = input.stage && STAGE_IDS.includes(input.stage) ? input.stage : 'basvuru';
    const elec_cut = input.elec_cut ? 1 : 0;
    const water_cut = input.water_cut ? 1 : 0;
    const gas_cut = input.gas_cut ? 1 : 0;
    const asbestos_cleared = input.asbestos_cleared ? 1 : 0;
    const evac_complete = input.evac_complete ? 1 : 0;

    if (POST_EVAC_STAGES.has(stage) && !(elec_cut && water_cut && gas_cut && asbestos_cleared)) {
      throw new ValidationError(GUARDRAIL_ERROR_MSG, 400);
    }

    const countRow = sqlite.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM projects').get();
    const nextNum = 101 + Number(countRow.max_id);
    const code = `KD-2026-${nextNum}`;

    const district = String(input.district || 'Kadıköy').trim();
    const baseCoord = DISTRICT_COORDS[district] || DISTRICT_COORDS['Kadıköy'];
    const offset = (Number(countRow.max_id) % 7) * 0.0022;
    const lat = input.lat !== undefined ? Number(input.lat) : Number((baseCoord.lat + offset).toFixed(4));
    const lng = input.lng !== undefined ? Number(input.lng) : Number((baseCoord.lng + offset).toFixed(4));

    const unitCount = Math.max(1, Number(input.unit_count));
    const commercialCount = Math.max(0, Number(input.commercial_count || 0));
    const residentCount =
      input.resident_count !== undefined && Number(input.resident_count) >= 0
        ? Number(input.resident_count)
        : unitCount * 3;
    const riskScoreMap = { cok_yuksek: 90, yuksek: 78, orta: 58, dusk_yeni: 18 };
    const riskScore =
      input.risk_score !== undefined
        ? Math.min(100, Math.max(0, Number(input.risk_score)))
        : riskScoreMap[input.risk_level] ?? 75;

    let contractorId = input.contractor_id ? Number(input.contractor_id) : null;
    let contractorName = String(input.contractor || '').trim();
    if (contractorId) {
      const c = sqlite.prepare('SELECT name FROM contractors WHERE id = ?').get(contractorId);
      if (c && !contractorName) contractorName = c.name;
    }

    const updatedAt = nowIsoTimestamp();
    const res = sqlite
      .prepare(`
        INSERT INTO projects (
          code, name, district, mahalle, ada, parsel, address, lat, lng, parcel_area_sqm,
          construct_year, old_floors, new_floors, concrete_grade, soil_class, pera_grade,
          risk_level, risk_score, zone_type, unit_count, commercial_count, resident_count,
          old_avg_net_sqm, new_avg_net_sqm, new_total_sqm, contract_model,
          estimated_unit_cost_tl, estimated_total_budget_tl, underground_cost_tl,
          mansard_status, has_setback_floor, stage, hakedis_stage, hakedis_wait_days,
          elec_cut, water_cut, gas_cut, asbestos_cleared, evac_complete, construction_pct,
          contractor_id, contractor, trafo_request_sqm, aykome_ban,
          neighbor_pre_evidence_ok, neighbor_anchor_ok, upfront_deed_flag, blanket_poa_flag,
          post_evac_hookup_flag, days_stalled, deadline_date, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        code,
        String(input.name).trim(),
        district,
        String(input.mahalle).trim(),
        String(input.ada).trim(),
        String(input.parsel).trim(),
        String(input.address).trim(),
        lat,
        lng,
        Number(input.parcel_area_sqm || 520),
        Number(input.construct_year),
        Number(input.old_floors || 5),
        Number(input.new_floors || 6),
        String(input.concrete_grade || 'C12').trim(),
        String(input.soil_class || 'ZC').trim(),
        String(input.pera_grade || 'D').trim(),
        String(input.risk_level).trim(),
        riskScore,
        String(input.zone_type || 'riskli_yapi').trim(),
        unitCount,
        commercialCount,
        residentCount,
        Number(input.old_avg_net_sqm || 105),
        Number(input.new_avg_net_sqm || 82),
        Number(input.new_total_sqm || unitCount * 115),
        String(input.contract_model || 'Yarısı Bizden + Malik Özkaynak').trim(),
        Number(input.estimated_unit_cost_tl || 3800000),
        Number(input.estimated_total_budget_tl || unitCount * 3800000),
        Number(input.underground_cost_tl || unitCount * 850000),
        String(input.mansard_status || 'YOK').trim(),
        input.has_setback_floor !== undefined ? (input.has_setback_floor ? 1 : 0) : 1,
        stage,
        String(input.hakedis_stage || 'ruhsat').trim(),
        Number(input.hakedis_wait_days || 0),
        elec_cut,
        water_cut,
        gas_cut,
        asbestos_cleared,
        evac_complete,
        Number(input.construction_pct || 0),
        contractorId,
        contractorName,
        Number(input.trafo_request_sqm || 0),
        input.aykome_ban ? 1 : 0,
        input.neighbor_pre_evidence_ok ? 1 : 0,
        input.neighbor_anchor_ok ? 1 : 0,
        input.upfront_deed_flag ? 1 : 0,
        input.blanket_poa_flag ? 1 : 0,
        input.post_evac_hookup_flag ? 1 : 0,
        Number(input.days_stalled || 0),
        String(input.deadline_date || '').trim(),
        String(input.notes || '').trim(),
        updatedAt
      );

    const projectId = Number(res.lastInsertRowid);
    sqlite
      .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
      .run(projectId, 'Kentsel Dönüşüm Ofisi', `${code} dosyası oluşturuldu (${district} / ${input.mahalle}, Ada ${input.ada}/Parsel ${input.parsel}).`, updatedAt);

    return getProjectDetail(projectId);
  }

  function updateProject(id, patch) {
    const existing = sqlite.prepare('SELECT * FROM projects WHERE id = ?').get(Number(id));
    if (!existing) throw new ValidationError('Proje dosyası bulunamadı.', 404);

    const nextStage = patch.stage !== undefined ? String(patch.stage) : existing.stage;
    if (!STAGE_IDS.includes(nextStage)) {
      throw new ValidationError(`Geçersiz süreç aşaması: ${nextStage}`);
    }

    const nextElec = patch.elec_cut !== undefined ? (patch.elec_cut ? 1 : 0) : existing.elec_cut;
    const nextWater = patch.water_cut !== undefined ? (patch.water_cut ? 1 : 0) : existing.water_cut;
    const nextGas = patch.gas_cut !== undefined ? (patch.gas_cut ? 1 : 0) : existing.gas_cut;
    const nextAsbestos =
      patch.asbestos_cleared !== undefined ? (patch.asbestos_cleared ? 1 : 0) : existing.asbestos_cleared;
    const nextEvac = patch.evac_complete !== undefined ? (patch.evac_complete ? 1 : 0) : existing.evac_complete;

    if (POST_EVAC_STAGES.has(nextStage) && !(nextElec && nextWater && nextGas && nextAsbestos)) {
      throw new ValidationError(GUARDRAIL_ERROR_MSG, 400);
    }

    const nextPct =
      patch.construction_pct !== undefined
        ? Math.min(100, Math.max(0, Number(patch.construction_pct)))
        : existing.construction_pct;
    const nextHakedis =
      patch.hakedis_stage !== undefined ? String(patch.hakedis_stage).trim() : existing.hakedis_stage;
    const nextTrafo =
      patch.trafo_request_sqm !== undefined ? Math.max(0, Number(patch.trafo_request_sqm)) : existing.trafo_request_sqm;
    const nextAykome = patch.aykome_ban !== undefined ? (patch.aykome_ban ? 1 : 0) : existing.aykome_ban;
    const nextPreEv =
      patch.neighbor_pre_evidence_ok !== undefined
        ? patch.neighbor_pre_evidence_ok
          ? 1
          : 0
        : existing.neighbor_pre_evidence_ok;
    const nextAnchor =
      patch.neighbor_anchor_ok !== undefined ? (patch.neighbor_anchor_ok ? 1 : 0) : existing.neighbor_anchor_ok;
    const nextUpfrontDeed =
      patch.upfront_deed_flag !== undefined ? (patch.upfront_deed_flag ? 1 : 0) : existing.upfront_deed_flag;
    const nextBlanketPoa =
      patch.blanket_poa_flag !== undefined ? (patch.blanket_poa_flag ? 1 : 0) : existing.blanket_poa_flag;
    const nextMansard =
      patch.mansard_status !== undefined ? String(patch.mansard_status).trim() : existing.mansard_status;
    const nextContractor =
      patch.contractor !== undefined ? String(patch.contractor).trim() : existing.contractor;
    const nextDeadline =
      patch.deadline_date !== undefined ? String(patch.deadline_date).trim() : existing.deadline_date;
    const nextNotes = patch.notes !== undefined ? String(patch.notes).trim() : existing.notes;
    const updatedAt = nowIsoTimestamp();

    sqlite
      .prepare(`
        UPDATE projects SET
          stage = ?, elec_cut = ?, water_cut = ?, gas_cut = ?, asbestos_cleared = ?,
          evac_complete = ?, construction_pct = ?, hakedis_stage = ?, trafo_request_sqm = ?,
          aykome_ban = ?, neighbor_pre_evidence_ok = ?, neighbor_anchor_ok = ?,
          upfront_deed_flag = ?, blanket_poa_flag = ?, mansard_status = ?,
          contractor = ?, deadline_date = ?, notes = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        nextStage, nextElec, nextWater, nextGas, nextAsbestos,
        nextEvac, nextPct, nextHakedis, nextTrafo,
        nextAykome, nextPreEv, nextAnchor,
        nextUpfrontDeed, nextBlanketPoa, nextMansard,
        nextContractor, nextDeadline, nextNotes, updatedAt,
        Number(id)
      );

    const changes = [];
    if (nextStage !== existing.stage) {
      const stageMeta = STAGES.find((s) => s.id === nextStage);
      changes.push(`Aşama "${stageMeta?.label || nextStage}" olarak güncellendi`);
    }
    if (nextHakedis !== existing.hakedis_stage) changes.push(`Hakediş dilimi: ${nextHakedis}`);
    if (nextElec !== existing.elec_cut) changes.push(`Elektrik kesimi: ${nextElec ? 'Tamamlandı' : 'Bekliyor'}`);
    if (nextWater !== existing.water_cut) changes.push(`Su kesimi: ${nextWater ? 'Tamamlandı' : 'Bekliyor'}`);
    if (nextGas !== existing.gas_cut) changes.push(`Doğalgaz kesimi: ${nextGas ? 'Tamamlandı' : 'Bekliyor'}`);
    if (nextAsbestos !== existing.asbestos_cleared) changes.push(`Asbest raporu: ${nextAsbestos ? 'Onaylandı' : 'Bekliyor'}`);
    if (nextEvac !== existing.evac_complete) changes.push(`Bina tahliyesi: ${nextEvac ? 'Tamamlandı' : 'Devam ediyor'}`);
    if (nextPct !== existing.construction_pct) changes.push(`İnşaat ilerleme oranı: %${nextPct}`);
    if (nextPreEv !== existing.neighbor_pre_evidence_ok) changes.push(`Komşu ön delil tespiti: ${nextPreEv ? 'Tamamlandı' : 'Yok'}`);
    if (nextAnchor !== existing.neighbor_anchor_ok) changes.push(`Komşu ankraj muvafakati: ${nextAnchor ? 'Alındı' : 'Bekliyor'}`);

    if (changes.length > 0) {
      sqlite
        .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
        .run(Number(id), String(patch.actor || 'Belediye / Saha Yetkilisi'), changes.join(' • '), updatedAt);
    }

    return getProjectDetail(id);
  }

  function createOwner(input) {
    const projectId = Number(input.project_id);
    const project = sqlite.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
    if (!project) throw new ValidationError('İlgili proje dosyası bulunamadı.', 404);
    if (!input.full_name || !input.unit_label) {
      throw new ValidationError('Ad soyad ve bağımsız bölüm bilgisi zorunludur.');
    }

    const role = input.role === 'kiraci' ? 'kiraci' : 'malik';
    const unitType = input.unit_type === 'isyeri' ? 'isyeri' : 'konut';
    const shareNum = role === 'kiraci' ? 0 : Math.max(0, Number(input.share_num || 100));
    const shareDen = Math.max(1, Number(input.share_den || 1000));
    const consensusStatus = ['kabul', 'gorusuluyor', 'itiraz'].includes(input.consensus_status)
      ? input.consensus_status
      : 'gorusuluyor';
    const supportChoice = input.support_choice === 'KIRA_YARDIMI' ? 'KIRA_YARDIMI' : 'YARISI_BIZDEN';
    const rentAidStatus =
      supportChoice === 'YARISI_BIZDEN'
        ? 'onay_bekliyor'
        : ['odeniyor', 'onay_bekliyor', 'basvurulmadi', 'tamamlandi'].includes(input.rent_aid_status)
        ? input.rent_aid_status
        : 'basvurulmadi';
    const monthlyAidTl = supportChoice === 'YARISI_BIZDEN' ? 0 : Math.max(0, Number(input.monthly_aid_tl || 8000));

    const res = sqlite
      .prepare(`
        INSERT INTO owners (
          project_id, full_name, tc_masked, phone, role, unit_type, unit_order, occupant_type,
          unit_label, old_net_sqm, new_net_sqm, share_num, share_den, spk_value_share_pct,
          is_retiree, income_bracket, consensus_status, evacuated, support_choice,
          rent_aid_status, monthly_aid_tl, paid_installment_pct, in_default, sukna_requested
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        projectId,
        String(input.full_name).trim(),
        String(input.tc_masked || '100*****000').trim(),
        String(input.phone || '0532 000 00 00').trim(),
        role,
        unitType,
        Math.max(1, Number(input.unit_order || 1)),
        role === 'kiraci' ? 'KIRACI' : String(input.occupant_type || 'MALIK'),
        String(input.unit_label).trim(),
        Number(input.old_net_sqm || 100),
        Number(input.new_net_sqm || 80),
        shareNum,
        shareDen,
        Number(input.spk_value_share_pct || (shareNum / shareDen) * 100),
        input.is_retiree ? 1 : 0,
        String(input.income_bracket || 'STANDARD'),
        consensusStatus,
        input.evacuated ? 1 : 0,
        supportChoice,
        rentAidStatus,
        monthlyAidTl,
        0,
        0,
        0
      );

    sqlite
      .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
      .run(projectId, 'Hak Sahipliği Birimi', `${input.full_name} (${input.unit_label}) hak sahibi olarak eklendi.`, nowIsoTimestamp());

    const owner = sqlite.prepare('SELECT * FROM owners WHERE id = ?').get(Number(res.lastInsertRowid));
    return { owner, projectDetail: getProjectDetail(projectId) };
  }

  function updateOwner(id, patch) {
    const existing = sqlite.prepare('SELECT * FROM owners WHERE id = ?').get(Number(id));
    if (!existing) throw new ValidationError('Hak sahibi kaydı bulunamadı.', 404);

    const consensus_status =
      patch.consensus_status !== undefined ? patch.consensus_status : existing.consensus_status;
    if (!['kabul', 'gorusuluyor', 'itiraz'].includes(consensus_status)) {
      throw new ValidationError('Geçersiz uzlaşma durumu.');
    }

    const evacuated = patch.evacuated !== undefined ? (patch.evacuated ? 1 : 0) : existing.evacuated;
    const support_choice =
      patch.support_choice !== undefined
        ? patch.support_choice === 'KIRA_YARDIMI'
          ? 'KIRA_YARDIMI'
          : 'YARISI_BIZDEN'
        : existing.support_choice;

    let rent_aid_status =
      patch.rent_aid_status !== undefined ? patch.rent_aid_status : existing.rent_aid_status;
    let monthly_aid_tl =
      patch.monthly_aid_tl !== undefined ? Math.max(0, Number(patch.monthly_aid_tl)) : existing.monthly_aid_tl;

    // Enforce m. 16/7 mutual exclusivity when support_choice switches
    if (patch.support_choice !== undefined) {
      if (support_choice === 'YARISI_BIZDEN') {
        monthly_aid_tl = 0;
        if (rent_aid_status === 'odeniyor') rent_aid_status = 'tamamlandi';
      } else {
        monthly_aid_tl = existing.role === 'kiraci' ? 0 : 8000;
        if (rent_aid_status === 'basvurulmadi') rent_aid_status = 'odeniyor';
      }
    }

    if (!['odeniyor', 'onay_bekliyor', 'basvurulmadi', 'tamamlandi'].includes(rent_aid_status)) {
      throw new ValidationError('Geçersiz kira yardımı durumu.');
    }

    const sukna_requested =
      patch.sukna_requested !== undefined ? (patch.sukna_requested ? 1 : 0) : existing.sukna_requested;

    sqlite
      .prepare(`
        UPDATE owners
        SET consensus_status = ?, evacuated = ?, support_choice = ?,
            rent_aid_status = ?, monthly_aid_tl = ?, sukna_requested = ?
        WHERE id = ?
      `)
      .run(consensus_status, evacuated, support_choice, rent_aid_status, monthly_aid_tl, sukna_requested, Number(id));

    const labelMap = { kabul: 'Uzlaştı', gorusuluyor: 'Görüşülüyor', itiraz: 'İtiraz' };
    sqlite
      .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
      .run(
        existing.project_id,
        'Malik / Uzlaşma Birimi',
        `${existing.full_name} güncellendi: Uzlaşma=${labelMap[consensus_status]}, Tercih=${support_choice}${sukna_requested ? ', Hazine Sükna Talebi' : ''}.`,
        nowIsoTimestamp()
      );

    const owner = sqlite.prepare('SELECT * FROM owners WHERE id = ?').get(Number(id));
    return { owner, projectDetail: getProjectDetail(existing.project_id) };
  }

  function createInspection(input) {
    const projectId = Number(input.project_id);
    const project = sqlite.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
    if (!project) throw new ValidationError('İlgili proje dosyası bulunamadı.', 404);
    if (!input.inspection_type || !input.inspector || !input.summary) {
      throw new ValidationError('Denetim türü, denetçi adı ve özet bilgisi zorunludur.');
    }

    const resultStatus = ['uygun', 'eksik_var', 'kritik'].includes(input.result_status)
      ? input.result_status
      : 'uygun';
    const inspectedAt = String(input.inspected_at || nowIsoDate()).trim();

    const res = sqlite
      .prepare(`
        INSERT INTO inspections (project_id, inspection_type, inspector, result_status, summary, inspected_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        projectId,
        String(input.inspection_type).trim(),
        String(input.inspector).trim(),
        resultStatus,
        String(input.summary).trim(),
        inspectedAt
      );

    sqlite
      .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
      .run(
        projectId,
        String(input.inspector).trim(),
        `Yeni saha tutanağı: ${input.inspection_type} (${resultStatus}).`,
        nowIsoTimestamp()
      );

    const inspection = sqlite
      .prepare(`
        SELECT i.*, p.code AS project_code, p.name AS project_name, p.district AS project_district, p.mahalle AS project_mahalle
        FROM inspections i
        JOIN projects p ON p.id = i.project_id
        WHERE i.id = ?
      `)
      .get(Number(res.lastInsertRowid));

    return { inspection, projectDetail: getProjectDetail(projectId) };
  }

  return {
    sqlite,
    close: () => sqlite.close(),
    getBootstrap,
    getProjectDetail,
    createProject,
    updateProject,
    createOwner,
    updateOwner,
    createInspection,
  };
}
