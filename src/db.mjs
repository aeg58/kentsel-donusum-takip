import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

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

export const MAHALLELER = [
  'Cumhuriyet Mah.',
  'Merkez Mah.',
  'Atatürk Mah.',
  'Yenişehir Mah.',
  'Fatih Mah.',
  'İstiklal Mah.',
];

const MAHALLE_ZONES = {
  'Cumhuriyet Mah.': { x: 25, y: 52, w: 230, h: 175 },
  'Merkez Mah.': { x: 285, y: 52, w: 230, h: 175 },
  'Atatürk Mah.': { x: 545, y: 52, w: 230, h: 175 },
  'Yenişehir Mah.': { x: 25, y: 262, w: 230, h: 195 },
  'Fatih Mah.': { x: 285, y: 262, w: 230, h: 195 },
  'İstiklal Mah.': { x: 545, y: 262, w: 230, h: 195 },
};

export const RISK_LEVELS = {
  cok_yuksek: 'Çok Yüksek Risk',
  yuksek: 'Yüksek Risk',
  orta: 'Orta Risk',
  dusk_yeni: 'Düşük / Yeni Yapı',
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

function createSchema(sqlite) {
  sqlite.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      mahalle TEXT NOT NULL,
      ada TEXT NOT NULL,
      parsel TEXT NOT NULL,
      address TEXT NOT NULL,
      construct_year INTEGER NOT NULL,
      concrete_grade TEXT NOT NULL DEFAULT 'C12',
      soil_class TEXT NOT NULL DEFAULT 'ZC',
      risk_level TEXT NOT NULL,
      risk_score INTEGER NOT NULL DEFAULT 75,
      unit_count INTEGER NOT NULL,
      commercial_count INTEGER NOT NULL DEFAULT 0,
      resident_count INTEGER NOT NULL,
      stage TEXT NOT NULL,
      elec_cut INTEGER NOT NULL DEFAULT 0,
      water_cut INTEGER NOT NULL DEFAULT 0,
      gas_cut INTEGER NOT NULL DEFAULT 0,
      asbestos_cleared INTEGER NOT NULL DEFAULT 0,
      evac_complete INTEGER NOT NULL DEFAULT 0,
      construction_pct INTEGER NOT NULL DEFAULT 0,
      contractor TEXT NOT NULL DEFAULT '',
      deadline_date TEXT NOT NULL DEFAULT '',
      map_x REAL NOT NULL,
      map_y REAL NOT NULL,
      map_w REAL NOT NULL,
      map_h REAL NOT NULL,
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
      unit_label TEXT NOT NULL,
      share_num REAL NOT NULL DEFAULT 0,
      share_den REAL NOT NULL DEFAULT 2400,
      consensus_status TEXT NOT NULL,
      evacuated INTEGER NOT NULL DEFAULT 0,
      rent_aid_status TEXT NOT NULL DEFAULT 'basvurulmadi',
      monthly_aid_tl INTEGER NOT NULL DEFAULT 8000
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

  const projects = [
    {
      code: 'KD-2026-101',
      name: 'Çınar Apartmanı',
      mahalle: 'Cumhuriyet Mah.',
      ada: '142',
      parsel: '8',
      address: 'Atatürk Bulvarı No: 48, Cumhuriyet Mah.',
      construct_year: 1984,
      concrete_grade: 'C10',
      soil_class: 'ZD',
      risk_level: 'cok_yuksek',
      risk_score: 92,
      unit_count: 16,
      commercial_count: 2,
      resident_count: 46,
      stage: 'uzlasma',
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 0,
      construction_pct: 0,
      contractor: 'Önerilen: Kentsel Yapı A.Ş.',
      deadline_date: '2026-12-10',
      map_x: 38,
      map_y: 68,
      map_w: 92,
      map_h: 64,
      notes: 'Salt çoğunluk (%50+1) sağlanmasına son 1 daire payı kaldı. 12.12.2026 tarihli malik toplantısı planlandı.',
      updated_at: '2026-11-24 14:20',
    },
    {
      code: 'KD-2026-102',
      name: 'Cumhuriyet Konutları A-B Blok',
      mahalle: 'Cumhuriyet Mah.',
      ada: '148',
      parsel: '14',
      address: 'Şehitlik Cad. No: 12, Cumhuriyet Mah.',
      construct_year: 1979,
      concrete_grade: 'C10',
      soil_class: 'ZE',
      risk_level: 'cok_yuksek',
      risk_score: 95,
      unit_count: 24,
      commercial_count: 4,
      resident_count: 68,
      stage: 'tahliye',
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 0,
      asbestos_cleared: 1,
      evac_complete: 0,
      construction_pct: 0,
      contractor: 'Anadolu Kentsel İnşaat',
      deadline_date: '2026-11-30',
      map_x: 146,
      map_y: 82,
      map_w: 96,
      map_h: 72,
      notes: 'Elektrik ve su kesimleri İGDAŞ/EDAŞ ile koordine edildi; doğalgaz mühürleme ve 1 kiracı tahliyesi bekleniyor.',
      updated_at: '2026-11-25 16:45',
    },
    {
      code: 'KD-2026-103',
      name: 'Merkez Pasajı ve Üst Konutlar',
      mahalle: 'Merkez Mah.',
      ada: '204',
      parsel: '3',
      address: 'Hükümet Meydanı Sok. No: 5, Merkez Mah.',
      construct_year: 1988,
      concrete_grade: 'C14',
      soil_class: 'ZC',
      risk_level: 'yuksek',
      risk_score: 81,
      unit_count: 18,
      commercial_count: 6,
      resident_count: 34,
      stage: 'kesinlesme',
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 0,
      construction_pct: 0,
      contractor: '',
      deadline_date: '2026-12-02',
      map_x: 298,
      map_y: 66,
      map_w: 100,
      map_h: 66,
      notes: '6306 sayılı kanun gereği 15 günlük itiraz süresi takip ediliyor; tapu müdürlüğüne riskli yapı şerhi işlendi.',
      updated_at: '2026-11-22 11:10',
    },
    {
      code: 'KD-2026-104',
      name: 'Lalezar Sitesi 1. Etap',
      mahalle: 'Merkez Mah.',
      ada: '219',
      parsel: '21',
      address: 'Gazi Cad. No: 88, Merkez Mah.',
      construct_year: 1982,
      concrete_grade: 'C12',
      soil_class: 'ZD',
      risk_level: 'cok_yuksek',
      risk_score: 89,
      unit_count: 32,
      commercial_count: 2,
      resident_count: 92,
      stage: 'yikim',
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 0,
      contractor: 'Bosphorus Yıkım & Hafriyat Ltd.',
      deadline_date: '2026-12-08',
      map_x: 412,
      map_y: 138,
      map_w: 92,
      map_h: 74,
      notes: 'Tüm altyapı kesimleri ve asbest sökümü tamamlandı. Sulu yıkım ve toz bastırma ekibi sahada.',
      updated_at: '2026-11-25 09:30',
    },
    {
      code: 'KD-2026-105',
      name: 'Palmiye Apartmanı',
      mahalle: 'Atatürk Mah.',
      ada: '311',
      parsel: '6',
      address: 'Zübeyde Hanım Cad. No: 31, Atatürk Mah.',
      construct_year: 1991,
      concrete_grade: 'C14',
      soil_class: 'ZC',
      risk_level: 'yuksek',
      risk_score: 78,
      unit_count: 14,
      commercial_count: 0,
      resident_count: 41,
      stage: 'risk_tespiti',
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 0,
      construction_pct: 0,
      contractor: '',
      deadline_date: '2026-12-18',
      map_x: 560,
      map_y: 66,
      map_w: 88,
      map_h: 62,
      notes: 'Lisanslı kuruluştan 12 adet karot numunesi alındı; basınç dayanımı 11.4 MPa ölçüldü. ARAAD yüklemesi yapılıyor.',
      updated_at: '2026-11-23 15:00',
    },
    {
      code: 'KD-2026-106',
      name: 'Hisar Blokları',
      mahalle: 'Atatürk Mah.',
      ada: '325',
      parsel: '19',
      address: '19 Mayıs Sok. No: 17, Atatürk Mah.',
      construct_year: 1986,
      concrete_grade: 'C12',
      soil_class: 'ZC',
      risk_level: 'yuksek',
      risk_score: 84,
      unit_count: 20,
      commercial_count: 2,
      resident_count: 58,
      stage: 'proje_ruhsat',
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 0,
      contractor: 'KentPlus Yapı A.Ş.',
      deadline_date: '2027-01-15',
      map_x: 668,
      map_y: 122,
      map_w: 94,
      map_h: 72,
      notes: 'Mimari ve statik avan proje onaylandı. Emsal artışı ve otopark çözümü için İmar Müdürlüğü ruhsat harcı tahakkuku aşamasında.',
      updated_at: '2026-11-21 17:15',
    },
    {
      code: 'KD-2026-107',
      name: 'Güneş Sitesi C-D Blok',
      mahalle: 'Yenişehir Mah.',
      ada: '408',
      parsel: '11',
      address: 'Barış Manço Bulvarı No: 102, Yenişehir Mah.',
      construct_year: 1981,
      concrete_grade: 'C10',
      soil_class: 'ZD',
      risk_level: 'cok_yuksek',
      risk_score: 91,
      unit_count: 28,
      commercial_count: 0,
      resident_count: 84,
      stage: 'insaat',
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 64,
      contractor: 'Belediye İştiraki KENTAŞ A.Ş.',
      deadline_date: '2027-04-30',
      map_x: 40,
      map_y: 280,
      map_w: 100,
      map_h: 76,
      notes: 'Kaba inşaat %100 tamamlandı. 4. hakediş onaylandı; dış cephe mantolama ve mekanik tesisat montajı sürüyor.',
      updated_at: '2026-11-25 13:40',
    },
    {
      code: 'KD-2026-108',
      name: 'Kardelen Apartmanı',
      mahalle: 'Yenişehir Mah.',
      ada: '415',
      parsel: '4',
      address: 'Papatya Sok. No: 9, Yenişehir Mah.',
      construct_year: 1994,
      concrete_grade: 'C16',
      soil_class: 'ZC',
      risk_level: 'orta',
      risk_score: 62,
      unit_count: 10,
      commercial_count: 0,
      resident_count: 29,
      stage: 'basvuru',
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 0,
      construction_pct: 0,
      contractor: '',
      deadline_date: '2026-12-28',
      map_x: 158,
      map_y: 356,
      map_w: 84,
      map_h: 64,
      notes: 'Kat maliklerinin 3/10 ön başvurusu belediye Kentsel Dönüşüm Ofisi tarafından kayda alındı. Arşiv proje temini bekleniyor.',
      updated_at: '2026-11-20 10:05',
    },
    {
      code: 'KD-2026-109',
      name: 'Fatih Sultan Evleri',
      mahalle: 'Fatih Mah.',
      ada: '512',
      parsel: '27',
      address: 'Fevzipaşa Cad. No: 63, Fatih Mah.',
      construct_year: 1977,
      concrete_grade: 'C10',
      soil_class: 'ZE',
      risk_level: 'cok_yuksek',
      risk_score: 94,
      unit_count: 22,
      commercial_count: 4,
      resident_count: 61,
      stage: 'uzlasma',
      elec_cut: 0,
      water_cut: 0,
      gas_cut: 0,
      asbestos_cleared: 0,
      evac_complete: 0,
      construction_pct: 0,
      contractor: 'Önerilen: Marmara Dönüşüm A.Ş.',
      deadline_date: '2026-11-29',
      map_x: 300,
      map_y: 280,
      map_w: 96,
      map_h: 72,
      notes: 'Zemin sıvılaşma riski yüksek bölge. %50+1 arsa payı uzlaşma toplantısında 2/3 çoğunluk yerine yeni salt çoğunluk bilgilendirmesi yapıldı.',
      updated_at: '2026-11-24 18:00',
    },
    {
      code: 'KD-2026-110',
      name: 'Yıldız Rezidans (Dönüşüm Sonrası)',
      mahalle: 'Fatih Mah.',
      ada: '528',
      parsel: '9',
      address: 'Vatan Cad. No: 22, Fatih Mah.',
      construct_year: 2026,
      concrete_grade: 'C35',
      soil_class: 'ZB',
      risk_level: 'dusk_yeni',
      risk_score: 12,
      unit_count: 24,
      commercial_count: 2,
      resident_count: 72,
      stage: 'iskan_teslim',
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 100,
      contractor: 'Belediye İştiraki KENTAŞ A.Ş.',
      deadline_date: '2026-11-15',
      map_x: 414,
      map_y: 358,
      map_w: 88,
      map_h: 66,
      notes: 'Yapı kullanma izin belgesi (İskan) düzenlendi. 24 bağımsız bölümde anahtar teslim töreni ve kira yardımı kapanışı tamamlandı.',
      updated_at: '2026-11-18 16:00',
    },
    {
      code: 'KD-2026-111',
      name: 'İstiklal Sıra Evler 2. Ada',
      mahalle: 'İstiklal Mah.',
      ada: '603',
      parsel: '15',
      address: 'Mithatpaşa Sok. No: 41, İstiklal Mah.',
      construct_year: 1983,
      concrete_grade: 'C12',
      soil_class: 'ZD',
      risk_level: 'yuksek',
      risk_score: 86,
      unit_count: 16,
      commercial_count: 2,
      resident_count: 44,
      stage: 'tahliye',
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 0,
      contractor: 'Ege Kent Dönüşüm Ltd.',
      deadline_date: '2026-12-04',
      map_x: 560,
      map_y: 282,
      map_w: 94,
      map_h: 70,
      notes: 'Tüm elektrik, su, gaz kesimleri ve asbest raporu tamamlandı; yıkım ruhsatı onayı için encümen/müdürlük imzası bekliyor.',
      updated_at: '2026-11-25 11:20',
    },
    {
      code: 'KD-2026-112',
      name: 'Bahar Apartmanı',
      mahalle: 'İstiklal Mah.',
      ada: '618',
      parsel: '7',
      address: 'Kurtuluş Cad. No: 14, İstiklal Mah.',
      construct_year: 1989,
      concrete_grade: 'C14',
      soil_class: 'ZC',
      risk_level: 'yuksek',
      risk_score: 79,
      unit_count: 12,
      commercial_count: 0,
      resident_count: 35,
      stage: 'insaat',
      elec_cut: 1,
      water_cut: 1,
      gas_cut: 1,
      asbestos_cleared: 1,
      evac_complete: 1,
      construction_pct: 38,
      contractor: 'Yüksel Yapı Mühendislik',
      deadline_date: '2027-07-20',
      map_x: 672,
      map_y: 356,
      map_w: 90,
      map_h: 68,
      notes: 'Radye temel ve 2. kat betonarme imalatı C35 beton ile döküldü; demir donatı laboratuvar testleri uygun.',
      updated_at: '2026-11-24 10:15',
    },
  ];

  const insertProject = sqlite.prepare(`
    INSERT INTO projects (
      code, name, mahalle, ada, parsel, address, construct_year, concrete_grade,
      soil_class, risk_level, risk_score, unit_count, commercial_count, resident_count,
      stage, elec_cut, water_cut, gas_cut, asbestos_cleared, evac_complete,
      construction_pct, contractor, deadline_date, map_x, map_y, map_w, map_h, notes, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?
    )
  `);

  const projectIdByCode = {};
  for (const p of projects) {
    const res = insertProject.run(
      p.code, p.name, p.mahalle, p.ada, p.parsel, p.address, p.construct_year, p.concrete_grade,
      p.soil_class, p.risk_level, p.risk_score, p.unit_count, p.commercial_count, p.resident_count,
      p.stage, p.elec_cut, p.water_cut, p.gas_cut, p.asbestos_cleared, p.evac_complete,
      p.construction_pct, p.contractor, p.deadline_date, p.map_x, p.map_y, p.map_w, p.map_h, p.notes, p.updated_at
    );
    projectIdByCode[p.code] = Number(res.lastInsertRowid);
  }

  // Seed owners — carefully crafted so KD-2026-101 sits at 46.7% (420/900) and toggling 1 owner crosses >50%
  // KD-2026-109 sits at 45.0% (450/1000)
  const owners = [
    // KD-2026-101 (Çınar Apartmanı) - total malik share_num = 900, agreed = 420 (46.7%)
    { code: 'KD-2026-101', full_name: 'Ahmet Yılmaz', tc_masked: '284*****912', phone: '0532 411 22 10', role: 'malik', unit_label: 'Daire 1', share_num: 180, share_den: 900, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 8500 },
    { code: 'KD-2026-101', full_name: 'Fatma Demir', tc_masked: '193*****408', phone: '0533 782 14 55', role: 'malik', unit_label: 'Daire 2', share_num: 240, share_den: 900, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 8500 },
    { code: 'KD-2026-101', full_name: 'Mehmet Aksoy', tc_masked: '412*****631', phone: '0542 309 88 21', role: 'malik', unit_label: 'Daire 3', share_num: 180, share_den: 900, consensus_status: 'gorusuluyor', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8500 },
    { code: 'KD-2026-101', full_name: 'Zeynep Karahan', tc_masked: '356*****119', phone: '0535 612 47 03', role: 'malik', unit_label: 'Dükkan A', share_num: 300, share_den: 900, consensus_status: 'itiraz', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 12000 },
    { code: 'KD-2026-101', full_name: 'Emre Çelik', tc_masked: '509*****774', phone: '0555 218 93 40', role: 'kiraci', unit_label: 'Daire 2 (Kiracı)', share_num: 0, share_den: 900, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 6500 },

    // KD-2026-102 (Cumhuriyet Konutları A-B Blok) - 100% consensus, evacuation in progress
    { code: 'KD-2026-102', full_name: 'Hüseyin Öztürk', tc_masked: '147*****520', phone: '0532 901 33 12', role: 'malik', unit_label: 'A Blok D.4', share_num: 400, share_den: 1200, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9000 },
    { code: 'KD-2026-102', full_name: 'Ayşe Şahin', tc_masked: '268*****843', phone: '0536 440 71 98', role: 'malik', unit_label: 'A Blok D.7', share_num: 400, share_den: 1200, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9000 },
    { code: 'KD-2026-102', full_name: 'Mustafa Kaya', tc_masked: '391*****205', phone: '0544 115 62 39', role: 'malik', unit_label: 'B Blok D.2', share_num: 400, share_den: 1200, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9000 },
    { code: 'KD-2026-102', full_name: 'Burak Yıldırım', tc_masked: '614*****338', phone: '0538 774 19 06', role: 'kiraci', unit_label: 'B Blok D.5', share_num: 0, share_den: 1200, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'odeniyor', monthly_aid_tl: 6500 },

    // KD-2026-103 (Merkez Pasajı)
    { code: 'KD-2026-103', full_name: 'Kemal Arslan', tc_masked: '182*****990', phone: '0532 553 10 44', role: 'malik', unit_label: 'Pasaj Dükkan 1-2', share_num: 500, share_den: 1000, consensus_status: 'gorusuluyor', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 12000 },
    { code: 'KD-2026-103', full_name: 'Hatice Koç', tc_masked: '229*****614', phone: '0533 884 25 17', role: 'malik', unit_label: 'Daire 3', share_num: 250, share_den: 1000, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8500 },
    { code: 'KD-2026-103', full_name: 'Selçuk Aydın', tc_masked: '445*****307', phone: '0541 290 64 72', role: 'malik', unit_label: 'Daire 6', share_num: 250, share_den: 1000, consensus_status: 'itiraz', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8500 },

    // KD-2026-104 (Lalezar Sitesi 1. Etap) - 85% agreed, demolition stage
    { code: 'KD-2026-104', full_name: 'Nihal Polat', tc_masked: '310*****452', phone: '0532 670 81 19', role: 'malik', unit_label: 'Daire 1', share_num: 450, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9500 },
    { code: 'KD-2026-104', full_name: 'İbrahim Doğan', tc_masked: '574*****128', phone: '0537 319 42 80', role: 'malik', unit_label: 'Daire 8', share_num: 400, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9500 },
    { code: 'KD-2026-104', full_name: 'Canan Özkan', tc_masked: '698*****765', phone: '0543 912 05 63', role: 'malik', unit_label: 'Daire 12', share_num: 150, share_den: 1000, consensus_status: 'itiraz', evacuated: 1, rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 9500 },
    { code: 'KD-2026-104', full_name: 'Onur Güneş', tc_masked: '712*****891', phone: '0554 602 38 14', role: 'kiraci', unit_label: 'Daire 4', share_num: 0, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 6500 },

    // KD-2026-105 (Palmiye Apartmanı)
    { code: 'KD-2026-105', full_name: 'Serdar Yavuz', tc_masked: '204*****519', phone: '0533 145 77 20', role: 'malik', unit_label: 'Daire 2', share_num: 350, share_den: 1000, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8500 },
    { code: 'KD-2026-105', full_name: 'Gülşen Erdoğan', tc_masked: '387*****640', phone: '0539 501 23 89', role: 'malik', unit_label: 'Daire 5', share_num: 350, share_den: 1000, consensus_status: 'gorusuluyor', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8500 },
    { code: 'KD-2026-105', full_name: 'Tarık Kurt', tc_masked: '491*****274', phone: '0542 876 54 11', role: 'malik', unit_label: 'Daire 9', share_num: 300, share_den: 1000, consensus_status: 'gorusuluyor', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8500 },

    // KD-2026-106 (Hisar Blokları) - 75% agreed, project & permit
    { code: 'KD-2026-106', full_name: 'Derya Aslan', tc_masked: '165*****830', phone: '0532 234 90 15', role: 'malik', unit_label: 'Daire 3', share_num: 450, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9000 },
    { code: 'KD-2026-106', full_name: 'Orhan Bulut', tc_masked: '528*****194', phone: '0534 712 36 48', role: 'malik', unit_label: 'Daire 10', share_num: 300, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9000 },
    { code: 'KD-2026-106', full_name: 'Meral Kılıç', tc_masked: '637*****502', phone: '0546 389 12 77', role: 'malik', unit_label: 'Dükkan 1', share_num: 250, share_den: 1000, consensus_status: 'itiraz', evacuated: 1, rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 11000 },

    // KD-2026-107 (Güneş Sitesi C-D Blok) - 90% agreed, under construction
    { code: 'KD-2026-107', full_name: 'Cemil Tunç', tc_masked: '275*****901', phone: '0532 490 18 26', role: 'malik', unit_label: 'C Blok D.1', share_num: 450, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9500 },
    { code: 'KD-2026-107', full_name: 'Sevgi Acar', tc_masked: '342*****683', phone: '0535 811 45 90', role: 'malik', unit_label: 'D Blok D.6', share_num: 450, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9500 },
    { code: 'KD-2026-107', full_name: 'Veli Bayram', tc_masked: '480*****115', phone: '0544 627 30 52', role: 'malik', unit_label: 'D Blok D.11', share_num: 100, share_den: 1000, consensus_status: 'gorusuluyor', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 9500 },
    { code: 'KD-2026-107', full_name: 'Deniz Kaplan', tc_masked: '759*****442', phone: '0553 194 68 37', role: 'kiraci', unit_label: 'C Blok D.5', share_num: 0, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 6500 },

    // KD-2026-108 (Kardelen Apartmanı)
    { code: 'KD-2026-108', full_name: 'Yasemin Tekin', tc_masked: '198*****327', phone: '0533 402 91 60', role: 'malik', unit_label: 'Daire 1', share_num: 400, share_den: 1000, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8000 },
    { code: 'KD-2026-108', full_name: 'Halil Çetin', tc_masked: '513*****789', phone: '0538 256 14 09', role: 'malik', unit_label: 'Daire 4', share_num: 600, share_den: 1000, consensus_status: 'gorusuluyor', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 8000 },

    // KD-2026-109 (Fatih Sultan Evleri) - 45% agreed (450/1000) -> toggling 1 owner crosses >50%
    { code: 'KD-2026-109', full_name: 'Recep Koçak', tc_masked: '246*****651', phone: '0532 741 59 33', role: 'malik', unit_label: 'Daire 2', share_num: 250, share_den: 1000, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 9000 },
    { code: 'KD-2026-109', full_name: 'Nermin Uçar', tc_masked: '369*****142', phone: '0536 892 40 18', role: 'malik', unit_label: 'Daire 5', share_num: 200, share_den: 1000, consensus_status: 'kabul', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 9000 },
    { code: 'KD-2026-109', full_name: 'Kadir Güler', tc_masked: '472*****809', phone: '0545 318 67 24', role: 'malik', unit_label: 'Daire 8', share_num: 300, share_den: 1000, consensus_status: 'gorusuluyor', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 9000 },
    { code: 'KD-2026-109', full_name: 'Süleyman Eren', tc_masked: '581*****934', phone: '0531 609 22 75', role: 'malik', unit_label: 'Dükkan 2', share_num: 250, share_den: 1000, consensus_status: 'itiraz', evacuated: 0, rent_aid_status: 'basvurulmadi', monthly_aid_tl: 12000 },

    // KD-2026-110 (Yıldız Rezidans) - 100% completed
    { code: 'KD-2026-110', full_name: 'Filiz Sönmez', tc_masked: '154*****216', phone: '0532 330 78 41', role: 'malik', unit_label: 'Daire 7', share_num: 500, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'tamamlandi', monthly_aid_tl: 9000 },
    { code: 'KD-2026-110', full_name: 'Tuncay Özdemir', tc_masked: '623*****487', phone: '0537 945 12 68', role: 'malik', unit_label: 'Daire 14', share_num: 500, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'tamamlandi', monthly_aid_tl: 9000 },

    // KD-2026-111 (İstiklal Sıra Evler 2. Ada) - 100% agreed, cutoffs done, ready for yikim
    { code: 'KD-2026-111', full_name: 'Bülent Şen', tc_masked: '289*****573', phone: '0533 618 44 92', role: 'malik', unit_label: 'Daire 1', share_num: 400, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 8500 },
    { code: 'KD-2026-111', full_name: 'Hülya Korkmaz', tc_masked: '417*****368', phone: '0542 173 95 04', role: 'malik', unit_label: 'Daire 4', share_num: 350, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 8500 },
    { code: 'KD-2026-111', full_name: 'Ramazan Taş', tc_masked: '590*****812', phone: '0539 480 27 61', role: 'malik', unit_label: 'Daire 6', share_num: 250, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 8500 },

    // KD-2026-112 (Bahar Apartmanı) - 83% agreed, construction
    { code: 'KD-2026-112', full_name: 'Özgür Demirci', tc_masked: '331*****704', phone: '0532 820 63 15', role: 'malik', unit_label: 'Daire 2', share_num: 500, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 8500 },
    { code: 'KD-2026-112', full_name: 'Sibel Yılmaz', tc_masked: '466*****295', phone: '0535 904 11 82', role: 'malik', unit_label: 'Daire 5', share_num: 330, share_den: 1000, consensus_status: 'kabul', evacuated: 1, rent_aid_status: 'odeniyor', monthly_aid_tl: 8500 },
    { code: 'KD-2026-112', full_name: 'Metin Koçyiğit', tc_masked: '705*****618', phone: '0544 512 89 30', role: 'malik', unit_label: 'Daire 9', share_num: 170, share_den: 1000, consensus_status: 'itiraz', evacuated: 1, rent_aid_status: 'onay_bekliyor', monthly_aid_tl: 8500 },
  ];

  const insertOwner = sqlite.prepare(`
    INSERT INTO owners (
      project_id, full_name, tc_masked, phone, role, unit_label,
      share_num, share_den, consensus_status, evacuated, rent_aid_status, monthly_aid_tl
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const o of owners) {
    insertOwner.run(
      projectIdByCode[o.code], o.full_name, o.tc_masked, o.phone, o.role, o.unit_label,
      o.share_num, o.share_den, o.consensus_status, o.evacuated, o.rent_aid_status, o.monthly_aid_tl
    );
  }

  const inspections = [
    { code: 'KD-2026-101', type: 'Uzlaşma Toplantı Tutanağı', inspector: 'Şehir Plancısı Elif Aydın', result: 'eksik_var', summary: 'Maliklerin %46.7 arsa payı ile ön protokol imzalandı; Daire 3 maliki ile revize paylaşım oranı görüşülecek.', date: '2026-11-24' },
    { code: 'KD-2026-102', type: 'Tahliye & Altyapı Kontrolü', inspector: 'İnş. Müh. Murat Can', result: 'eksik_var', summary: 'Elektrik ve su sayaçları söküldü. B Blok D.5 kiracısı tahliye için 3 gün ek süre talep etti, doğalgaz vanası mühürlenecek.', date: '2026-11-25' },
    { code: 'KD-2026-103', type: 'Karot & Deprem Analizi', inspector: 'Yük. İnş. Müh. Selin Kaya', result: 'kritik', summary: 'Zemin kat kolonlarında etriye sıklaştırması eksik ve C14 altı beton kalitesi tespit edildi. Riskli yapı kararı kesinleşti.', date: '2026-11-19' },
    { code: 'KD-2026-104', type: 'Asbest & Yıkım Güvenliği', inspector: 'İş Güvenliği Uzm. Kerem Doğan', result: 'uygun', summary: 'Asbest envanter raporu ve kontrollü söküm tamamlandı. Çevre güvenlik perdesi ve sulu yıkım sistemi kuruldu.', date: '2026-11-23' },
    { code: 'KD-2026-105', type: 'Karot & Deprem Analizi', inspector: 'Yük. İnş. Müh. Selin Kaya', result: 'kritik', summary: '12 adet karot ve röntgen taraması tamamlandı; ortalama beton dayanımı 11.4 MPa (C12 altı) olarak raporlandı.', date: '2026-11-22' },
    { code: 'KD-2026-106', type: 'Uzlaşma Toplantı Tutanağı', inspector: 'Av. Hakan Demir', result: 'uygun', summary: '%75 arsa payı sözleşmeleri noter onayından geçti; ruhsat projesi İmar Müdürlüğü incelemesine sunuldu.', date: '2026-11-18' },
    { code: 'KD-2026-107', type: 'Beton & Donatı Denetimi', inspector: 'Yapı Denetim Müh. Emre Arı', result: 'uygun', summary: '7. kat tavan betonu C35 numuneleri 28 günlük dayanım testinden başarıyla geçti.', date: '2026-11-24' },
    { code: 'KD-2026-109', type: 'Karot & Deprem Analizi', inspector: 'Jeoloji Müh. Burcu Akın', result: 'kritik', summary: 'ZE sınıfı alüvyon zemin üzerinde 1977 yapımı korozyonlu temel tespit edildi. Acil uzlaşma çağrısı yapıldı.', date: '2026-11-20' },
    { code: 'KD-2026-110', type: 'Beton & Donatı Denetimi', inspector: 'İmar Kontrol Şefi Tarık Er', result: 'uygun', summary: 'İskan öncesi sığınak, yangın merdiveni ve asansör ruhsat kontrolleri eksiksiz tamamlandı.', date: '2026-11-15' },
    { code: 'KD-2026-111', type: 'Asbest & Yıkım Güvenliği', inspector: 'İş Güvenliği Uzm. Kerem Doğan', result: 'uygun', summary: 'Elektrik, su, doğalgaz kesim belgeleri ile asbest temizlik raporu dosyaya eklendi. Yıkıma hazır.', date: '2026-11-25' },
    { code: 'KD-2026-112', type: 'Beton & Donatı Denetimi', inspector: 'Yapı Denetim Müh. Emre Arı', result: 'uygun', summary: '2. kat kolon ve kiriş donatı filiz boyları statik projeye %100 uygun bulundu.', date: '2026-11-23' },
  ];

  const insertInsp = sqlite.prepare(`
    INSERT INTO inspections (project_id, inspection_type, inspector, result_status, summary, inspected_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const ins of inspections) {
    insertInsp.run(projectIdByCode[ins.code], ins.type, ins.inspector, ins.result, ins.summary, ins.date);
  }

  const logs = [
    { code: 'KD-2026-101', actor: 'Şehir Plancısı Elif Aydın', text: 'Malik bilgilendirme toplantısı tutanağı işlendi. Salt çoğunluk için %3.4 pay kaldı.', at: '2026-11-24 14:20' },
    { code: 'KD-2026-102', actor: 'Zabıta & Tahliye Ekibi', text: 'Elektrik ve su kesim teyitleri sisteme girildi. Doğalgaz kesimi bekleniyor.', at: '2026-11-25 16:45' },
    { code: 'KD-2026-104', actor: 'Yıkım Ruhsat Birimi', text: '6306 güvenlik kontrolleri tamamlandığı için aşama Yıkım & Enkaz Kaldırma olarak güncellendi.', at: '2026-11-25 09:30' },
    { code: 'KD-2026-111', actor: 'İş Güvenliği Uzm. Kerem Doğan', text: 'Tüm altyapı kesimleri ve asbest raporu onaylandı; yıkım aşamasına geçişe hazır.', at: '2026-11-25 11:20' },
    { code: 'KD-2026-107', actor: 'Yapı Denetim Birimi', text: 'İnşaat ilerleme oranı %64 olarak güncellendi.', at: '2026-11-25 13:40' },
  ];

  const insertLog = sqlite.prepare(`
    INSERT INTO activity_logs (project_id, actor, action_text, created_at)
    VALUES (?, ?, ?, ?)
  `);
  for (const l of logs) {
    insertLog.run(projectIdByCode[l.code], l.actor, l.text, l.at);
  }
}

export function createDatabase(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new DatabaseSync(dbPath);
  createSchema(sqlite);
  seedIfEmpty(sqlite);

  function computeProjectMetrics(projectRow, ownerRows) {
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

    return {
      ...projectRow,
      malik_count: malikRows.length,
      kiraci_count: kiraciRows.length,
      consensus_pct,
      salt_cogunluk_ok,
      evacuated_units_pct,
      monthly_rent_aid_total_tl,
      cutoffs_ready,
    };
  }

  function listProjectsWithMetrics() {
    const projects = sqlite.prepare('SELECT * FROM projects ORDER BY id DESC').all();
    const allOwners = sqlite.prepare('SELECT * FROM owners ORDER BY id ASC').all();
    const ownersByProj = new Map();
    for (const o of allOwners) {
      if (!ownersByProj.has(o.project_id)) ownersByProj.set(o.project_id, []);
      ownersByProj.get(o.project_id).push(o);
    }
    return projects.map((p) => computeProjectMetrics(p, ownersByProj.get(p.id) || []));
  }

  function getBootstrap() {
    const projects = listProjectsWithMetrics();
    const owners = sqlite
      .prepare(`
        SELECT o.*, p.code AS project_code, p.name AS project_name, p.mahalle AS project_mahalle, p.stage AS project_stage
        FROM owners o
        JOIN projects p ON p.id = o.project_id
        ORDER BY o.id DESC
      `)
      .all();
    const inspections = sqlite
      .prepare(`
        SELECT i.*, p.code AS project_code, p.name AS project_name, p.mahalle AS project_mahalle
        FROM inspections i
        JOIN projects p ON p.id = i.project_id
        ORDER BY i.inspected_at DESC, i.id DESC
      `)
      .all();

    const stageCounts = STAGES.map((st) => ({
      ...st,
      count: projects.filter((p) => p.stage === st.id).length,
    }));

    const mahalleStats = MAHALLELER.map((mahalle) => {
      const subset = projects.filter((p) => p.mahalle === mahalle);
      const totalUnits = subset.reduce((s, p) => s + Number(p.unit_count), 0);
      const highRiskCount = subset.filter(
        (p) => p.risk_level === 'cok_yuksek' || p.risk_level === 'yuksek'
      ).length;
      const avgConsensus =
        subset.length > 0
          ? Math.round((subset.reduce((s, p) => s + p.consensus_pct, 0) / subset.length) * 10) / 10
          : 0;
      return {
        mahalle,
        project_count: subset.length,
        unit_count: totalUnits,
        high_risk_count: highRiskCount,
        avg_consensus_pct: avgConsensus,
      };
    });

    const totalBuildings = projects.length;
    const totalUnits = projects.reduce((s, p) => s + Number(p.unit_count), 0);
    const totalResidents = projects.reduce((s, p) => s + Number(p.resident_count), 0);
    const totalMonthlyAidTl = projects.reduce((s, p) => s + Number(p.monthly_rent_aid_total_tl), 0);
    const activeRentAidBeneficiaries = owners.filter((o) => o.rent_aid_status === 'odeniyor').length;
    const highRiskBuildings = projects.filter(
      (p) => p.risk_level === 'cok_yuksek' || p.risk_level === 'yuksek'
    ).length;
    const saltCogunlukReachedCount = projects.filter((p) => p.salt_cogunluk_ok).length;

    const alerts = [];
    for (const p of projects) {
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
          mahalle: p.mahalle,
          severity: 'kritik',
          title: 'Altyapı Kesimi / Asbest Eksik',
          detail: `Tahliye aşamasında eksik: ${missing.join(', ')}`,
          deadline_date: p.deadline_date,
        });
      } else if (p.stage === 'uzlasma' && !p.salt_cogunluk_ok) {
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: p.mahalle,
          severity: 'uyari',
          title: `%50+1 Salt Çoğunluk Bekleniyor (%${p.consensus_pct})`,
          detail: `Kanuni çoğunluğa ulaşmak için ek arsa payı uzlaşması gerekiyor.`,
          deadline_date: p.deadline_date,
        });
      } else if (p.stage === 'kesinlesme' && p.deadline_date) {
        alerts.push({
          project_id: p.id,
          code: p.code,
          name: p.name,
          mahalle: p.mahalle,
          severity: 'bilgi',
          title: '6306 Kanun Tebligat / İtiraz Süresi',
          detail: `Son yasal bildirim tarihi: ${p.deadline_date}`,
          deadline_date: p.deadline_date,
        });
      }
    }

    return {
      summary: {
        total_buildings: totalBuildings,
        total_units: totalUnits,
        total_residents: totalResidents,
        high_risk_buildings: highRiskBuildings,
        salt_cogunluk_reached: saltCogunlukReachedCount,
        total_monthly_aid_tl: totalMonthlyAidTl,
        active_rent_aid_beneficiaries: activeRentAidBeneficiaries,
        completed_projects: projects.filter((p) => p.stage === 'iskan_teslim').length,
      },
      stages: STAGES,
      stageCounts,
      mahalleStats,
      alerts,
      projects,
      owners,
      inspections,
    };
  }

  function getProjectDetail(id) {
    const projectRow = sqlite.prepare('SELECT * FROM projects WHERE id = ?').get(Number(id));
    if (!projectRow) return null;

    const owners = sqlite
      .prepare('SELECT * FROM owners WHERE project_id = ? ORDER BY role ASC, id ASC')
      .all(Number(id));
    const inspections = sqlite
      .prepare('SELECT * FROM inspections WHERE project_id = ? ORDER BY inspected_at DESC, id DESC')
      .all(Number(id));
    const logs = sqlite
      .prepare('SELECT * FROM activity_logs WHERE project_id = ? ORDER BY id DESC')
      .all(Number(id));

    return {
      project: computeProjectMetrics(projectRow, owners),
      owners,
      inspections,
      logs,
    };
  }

  function nextParcelSlot(mahalle) {
    const zone = MAHALLE_ZONES[mahalle] || MAHALLE_ZONES['Merkez Mah.'];
    const existing = sqlite
      .prepare('SELECT map_x, map_y FROM projects WHERE mahalle = ?')
      .all(mahalle);
    const idx = existing.length;
    const col = idx % 2;
    const row = Math.floor(idx / 2) % 2;
    return {
      map_x: zone.x + 14 + col * 108,
      map_y: zone.y + 18 + row * 82,
      map_w: 88,
      map_h: 62,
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
      throw new ValidationError(GUARDRAIL_ERROR_MSG);
    }

    const countRow = sqlite.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM projects').get();
    const nextNum = 101 + Number(countRow.max_id);
    const code = `KD-2026-${nextNum}`;

    const slot = nextParcelSlot(input.mahalle);
    const map_x = input.map_x !== undefined ? Number(input.map_x) : slot.map_x;
    const map_y = input.map_y !== undefined ? Number(input.map_y) : slot.map_y;
    const map_w = input.map_w !== undefined ? Number(input.map_w) : slot.map_w;
    const map_h = input.map_h !== undefined ? Number(input.map_h) : slot.map_h;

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

    const updatedAt = nowIsoTimestamp();
    const res = sqlite
      .prepare(`
        INSERT INTO projects (
          code, name, mahalle, ada, parsel, address, construct_year, concrete_grade,
          soil_class, risk_level, risk_score, unit_count, commercial_count, resident_count,
          stage, elec_cut, water_cut, gas_cut, asbestos_cleared, evac_complete,
          construction_pct, contractor, deadline_date, map_x, map_y, map_w, map_h, notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        code,
        String(input.name).trim(),
        String(input.mahalle).trim(),
        String(input.ada).trim(),
        String(input.parsel).trim(),
        String(input.address).trim(),
        Number(input.construct_year),
        String(input.concrete_grade || 'C12').trim(),
        String(input.soil_class || 'ZC').trim(),
        String(input.risk_level).trim(),
        riskScore,
        unitCount,
        commercialCount,
        residentCount,
        stage,
        elec_cut,
        water_cut,
        gas_cut,
        asbestos_cleared,
        evac_complete,
        Number(input.construction_pct || 0),
        String(input.contractor || '').trim(),
        String(input.deadline_date || '').trim(),
        map_x,
        map_y,
        map_w,
        map_h,
        String(input.notes || '').trim(),
        updatedAt
      );

    const projectId = Number(res.lastInsertRowid);
    sqlite
      .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
      .run(projectId, 'Kentsel Dönüşüm Ofisi', `${code} dosyası oluşturuldu (${input.mahalle}, Ada ${input.ada}/Parsel ${input.parsel}).`, updatedAt);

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
          evac_complete = ?, construction_pct = ?, contractor = ?, deadline_date = ?,
          notes = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        nextStage,
        nextElec,
        nextWater,
        nextGas,
        nextAsbestos,
        nextEvac,
        nextPct,
        nextContractor,
        nextDeadline,
        nextNotes,
        updatedAt,
        Number(id)
      );

    const changes = [];
    if (nextStage !== existing.stage) {
      const stageMeta = STAGES.find((s) => s.id === nextStage);
      changes.push(`Aşama "${stageMeta?.label || nextStage}" olarak güncellendi`);
    }
    if (nextElec !== existing.elec_cut) changes.push(`Elektrik kesimi: ${nextElec ? 'Tamamlandı' : 'Bekliyor'}`);
    if (nextWater !== existing.water_cut) changes.push(`Su kesimi: ${nextWater ? 'Tamamlandı' : 'Bekliyor'}`);
    if (nextGas !== existing.gas_cut) changes.push(`Doğalgaz kesimi: ${nextGas ? 'Tamamlandı' : 'Bekliyor'}`);
    if (nextAsbestos !== existing.asbestos_cleared) changes.push(`Asbest raporu: ${nextAsbestos ? 'Onaylandı' : 'Bekliyor'}`);
    if (nextEvac !== existing.evac_complete) changes.push(`Bina tahliyesi: ${nextEvac ? 'Tamamlandı' : 'Devam ediyor'}`);
    if (nextPct !== existing.construction_pct) changes.push(`İnşaat ilerleme oranı: %${nextPct}`);

    if (changes.length > 0) {
      sqlite
        .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
        .run(Number(id), String(patch.actor || 'Belediye Yetkilisi'), changes.join(' • '), updatedAt);
    }

    return getProjectDetail(id);
  }

  function createOwner(input) {
    const projectId = Number(input.project_id);
    const project = sqlite.prepare('SELECT id, code FROM projects WHERE id = ?').get(projectId);
    if (!project) throw new ValidationError('İlgili proje dosyası bulunamadı.', 404);

    if (!input.full_name || !input.unit_label) {
      throw new ValidationError('Ad soyad ve bağımsız bölüm bilgisi zorunludur.');
    }

    const role = input.role === 'kiraci' ? 'kiraci' : 'malik';
    const shareNum = role === 'kiraci' ? 0 : Math.max(0, Number(input.share_num || 100));
    const shareDen = Math.max(1, Number(input.share_den || 1000));
    const consensusStatus = ['kabul', 'gorusuluyor', 'itiraz'].includes(input.consensus_status)
      ? input.consensus_status
      : 'gorusuluyor';
    const rentAidStatus = ['odeniyor', 'onay_bekliyor', 'basvurulmadi', 'tamamlandi'].includes(input.rent_aid_status)
      ? input.rent_aid_status
      : 'basvurulmadi';
    const monthlyAidTl = Math.max(0, Number(input.monthly_aid_tl || 8500));
    const evacuated = input.evacuated ? 1 : 0;

    const res = sqlite
      .prepare(`
        INSERT INTO owners (
          project_id, full_name, tc_masked, phone, role, unit_label,
          share_num, share_den, consensus_status, evacuated, rent_aid_status, monthly_aid_tl
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        projectId,
        String(input.full_name).trim(),
        String(input.tc_masked || '100*****000').trim(),
        String(input.phone || '0532 000 00 00').trim(),
        role,
        String(input.unit_label).trim(),
        shareNum,
        shareDen,
        consensusStatus,
        evacuated,
        rentAidStatus,
        monthlyAidTl
      );

    sqlite
      .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
      .run(
        projectId,
        'Hak Sahipliği Birimi',
        `${input.full_name} (${input.unit_label}) hak sahibi olarak eklendi.`,
        nowIsoTimestamp()
      );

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
    const rent_aid_status =
      patch.rent_aid_status !== undefined ? patch.rent_aid_status : existing.rent_aid_status;
    if (!['odeniyor', 'onay_bekliyor', 'basvurulmadi', 'tamamlandi'].includes(rent_aid_status)) {
      throw new ValidationError('Geçersiz kira yardımı durumu.');
    }
    const monthly_aid_tl =
      patch.monthly_aid_tl !== undefined ? Math.max(0, Number(patch.monthly_aid_tl)) : existing.monthly_aid_tl;

    sqlite
      .prepare(`
        UPDATE owners
        SET consensus_status = ?, evacuated = ?, rent_aid_status = ?, monthly_aid_tl = ?
        WHERE id = ?
      `)
      .run(consensus_status, evacuated, rent_aid_status, monthly_aid_tl, Number(id));

    const labelMap = { kabul: 'Uzlaştı', gorusuluyor: 'Görüşülüyor', itiraz: 'İtiraz' };
    if (consensus_status !== existing.consensus_status || rent_aid_status !== existing.rent_aid_status) {
      sqlite
        .prepare('INSERT INTO activity_logs (project_id, actor, action_text, created_at) VALUES (?, ?, ?, ?)')
        .run(
          existing.project_id,
          'Uzlaşma & Kira Yardım Birimi',
          `${existing.full_name} (${existing.unit_label}) güncellendi: Uzlaşma=${labelMap[consensus_status]}, Kira Yardımı=${rent_aid_status}.`,
          nowIsoTimestamp()
        );
    }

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
        SELECT i.*, p.code AS project_code, p.name AS project_name, p.mahalle AS project_mahalle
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
