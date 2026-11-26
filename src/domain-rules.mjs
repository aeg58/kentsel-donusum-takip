export const OFFICIAL_UNIT_COST_3B_TL = 21050; // 3 Şubat 2026 Resmî Gazete III-B Konut Birim Maliyeti

export const YAMBIS_GROUP_LIMITS = {
  A: { label: 'Grup A (Sınırsız)', limit_tl: Infinity, limit_sqm: Infinity },
  B: { label: 'Grup B', limit_tl: 1733550000, limit_sqm: 82354 },
  C: { label: 'Grup C', limit_tl: 1238250000, limit_sqm: 58824 },
  D: { label: 'Grup D', limit_tl: 825500000, limit_sqm: 39216 },
  E: { label: 'Grup E', limit_tl: 474662500, limit_sqm: 22549 },
  F: { label: 'Grup F', limit_tl: 247650000, limit_sqm: 11765 },
  G: { label: 'Grup G', limit_tl: 130016250, limit_sqm: 6177 },
  H: { label: 'Grup H (Riskli: Deneyim/Bilanço Şartsız)', limit_tl: 44223214, limit_sqm: 2101 },
};

export const HAKEDIS_TRANCHES = [
  { id: 'ruhsat', label: 'Yapı Ruhsatı (%0 Ön Ödeme)', pct: 0 },
  { id: 'subasman', label: '1. Dilim: Kat İrtifakı & Subasman (%30)', pct: 30 },
  { id: 'kaba', label: '2. Dilim: Taşıyıcı Sistem / Kaba İnşaat (%30)', pct: 60 },
  { id: 'siva', label: '3. Dilim: Sıva & İnce İşler (%30)', pct: 90 },
  { id: 'iskan', label: '4. Dilim: Yapı Kullanma İzni / İskân (%10)', pct: 100 },
];

export function calculateSupportPackage(opts = {}) {
  const unitType = opts.unit_type === 'isyeri' ? 'isyeri' : 'konut';
  const unitOrder = Math.max(1, Number(opts.unit_order || 1));
  const occupantType = ['MALIK', 'KIRACI', 'BOS', 'SINIRLI_AYNI'].includes(opts.occupant_type)
    ? opts.occupant_type
    : 'MALIK';
  const programType = opts.program_type === 'KIRA_YARDIMI' ? 'KIRA_YARDIMI' : 'YARISI_BIZDEN';
  const zoneType = ['riskli_yapi', 'riskli_alan', 'rezerv_alan', 'ibb_riskli_rezerv'].includes(opts.zone_type)
    ? opts.zone_type
    : 'riskli_yapi';
  const incomeBracket = ['LOW_2MW', 'MID_3MW', 'STANDARD'].includes(opts.income_bracket)
    ? opts.income_bracket
    : 'STANDARD';
  const isRetiree = Boolean(opts.is_retiree);
  const peraDE = Boolean(opts.pera_de);
  const estimatedCostTl = Math.max(0, Number(opts.estimated_unit_cost_tl || 3800000));

  let grantTl = 0;
  let loanTl = 0;
  let evacBaseTl = 0;
  let evacOwnerTl = 0;
  let evacTenantTl = 0;
  let ministryRentMonthlyTl = 0;
  let ministryRentMonths = 0;
  let ministryRentTotalTl = 0;
  let conflictWarning = '';

  if (programType === 'YARISI_BIZDEN') {
    evacBaseTl = 125000;
    if (unitType === 'konut') {
      if (unitOrder === 1) {
        grantTl = 875000;
        loanTl = 875000;
      } else {
        grantTl = 0;
        loanTl = 1750000;
      }
    } else {
      if (unitOrder === 1) {
        grantTl = 437500;
        loanTl = 437500;
      } else {
        grantTl = 0;
        loanTl = 875000;
      }
    }

    if (occupantType === 'MALIK') {
      evacOwnerTl = evacBaseTl;
    } else if (occupantType === 'KIRACI') {
      evacTenantTl = evacBaseTl;
    }

    // 6306 Uygulama Yönetmeliği m. 16/7: Yarısı Bizden ile aylık 8.000 TL kira yardımı aynı anda alınamaz
    ministryRentMonthlyTl = 0;
    ministryRentMonths = 0;
    ministryRentTotalTl = 0;
    conflictWarning =
      '6306 Uygulama Yön. m. 16/7 gereği Yarısı Bizden paketi (125.000 TL tahliye + hibe/kredi) ile aylık 8.000 TL Bakanlık kira yardımı aynı bağımsız bölümde birleştirilemez.';
  } else {
    // KIRA_YARDIMI
    if (occupantType === 'KIRACI') {
      ministryRentMonthlyTl = 0;
      ministryRentMonths = 1;
      ministryRentTotalTl = 16000;
    } else if (occupantType === 'SINIRLI_AYNI') {
      ministryRentMonthlyTl = 0;
      ministryRentMonths = 1;
      ministryRentTotalTl = 40000;
    } else {
      ministryRentMonthlyTl = 8000;
      ministryRentMonths = zoneType === 'rezerv_alan' || zoneType === 'riskli_alan' ? 48 : 18;
      ministryRentTotalTl = ministryRentMonthlyTl * ministryRentMonths;
    }
  }

  // Stackable İBB / KİPTAŞ local support
  let ibbSubsidyPct = 0;
  if (incomeBracket === 'LOW_2MW') {
    ibbSubsidyPct = isRetiree ? 65 : 60;
  } else if (incomeBracket === 'MID_3MW') {
    ibbSubsidyPct = isRetiree ? 45 : 40;
  }
  const ibbSubsidyTl = Math.round(estimatedCostTl * (ibbSubsidyPct / 100));

  let ibbMonthlyRentTl = 0;
  if (zoneType === 'ibb_riskli_rezerv') {
    ibbMonthlyRentTl = isRetiree ? 20000 : 18000;
  } else if (peraDE) {
    if (occupantType === 'MALIK' || occupantType === 'KIRACI') {
      ibbMonthlyRentTl = isRetiree ? 12000 : 10000;
    } else if (occupantType === 'BOS') {
      ibbMonthlyRentTl = 6500;
    }
  }

  const constructionSupportTl = grantTl + loanTl;
  const ownerOutOfPocketGapTl = Math.max(0, estimatedCostTl - constructionSupportTl - ibbSubsidyTl);

  return {
    program_type: programType,
    unit_type: unitType,
    unit_order: unitOrder,
    occupant_type: occupantType,
    grant_tl: grantTl,
    loan_tl: loanTl,
    construction_support_tl: constructionSupportTl,
    evac_owner_tl: evacOwnerTl,
    evac_tenant_tl: evacTenantTl,
    ministry_rent_monthly_tl: ministryRentMonthlyTl,
    ministry_rent_months: ministryRentMonths,
    ministry_rent_total_tl: ministryRentTotalTl,
    ibb_subsidy_pct: ibbSubsidyPct,
    ibb_subsidy_tl: ibbSubsidyTl,
    ibb_monthly_rent_tl: ibbMonthlyRentTl,
    estimated_unit_cost_tl: estimatedCostTl,
    owner_out_of_pocket_gap_tl: ownerOutOfPocketGapTl,
    conflict_warning: conflictWarning,
  };
}

export function calculateLoanSchedule(loanTl, annualTufePct = 30) {
  const principal = Math.max(0, Number(loanTl || 0));
  const tufe = Math.max(0, Number(annualTufePct || 0));
  if (principal === 0) {
    return {
      loan_tl: 0,
      grace_months: 24,
      repayment_months: 120,
      annual_tufe_pct: tufe,
      first_year_monthly_tl: 0,
      total_repayment_tl: 0,
      years: [],
    };
  }

  const years = [];
  let remaining = principal;
  let totalPaid = 0;

  for (let repYear = 1; repYear <= 10; repYear += 1) {
    const calendarYearAfterPermit = repYear + 2; // Yıl 1-2 ödemesiz
    const remainingMonths = (11 - repYear) * 12;
    const indexRatePct = repYear === 1 ? 0 : tufe / 2;
    if (repYear > 1) {
      remaining = Math.round(remaining * (1 + indexRatePct / 100));
    }
    const monthlyPayment = Math.round(remaining / remainingMonths);
    const yearlyPaid = Math.min(remaining, monthlyPayment * 12);
    remaining = Math.max(0, remaining - yearlyPaid);
    totalPaid += yearlyPaid;

    years.push({
      year_label: `Ruhsat + ${calendarYearAfterPermit}. Yıl`,
      index_rate_pct: Number(indexRatePct.toFixed(2)),
      monthly_tl: monthlyPayment,
      yearly_paid_tl: yearlyPaid,
      remaining_end_tl: remaining,
    });
  }

  return {
    loan_tl: principal,
    grace_months: 24,
    repayment_months: 120,
    annual_tufe_pct: tufe,
    first_year_monthly_tl: years[0]?.monthly_tl || 0,
    total_repayment_tl: totalPaid,
    years,
  };
}

export function calculateKdvAndFees(unitType = 'konut', netSqm = 95, unitValueTl = 6500000) {
  const sqm = Math.max(1, Number(netSqm || 95));
  const value = Math.max(0, Number(unitValueTl || 0));

  let effectiveRatePct = 1;
  if (unitType === 'isyeri') {
    effectiveRatePct = 20;
  } else if (sqm >= 150) {
    const lowPart = 150 / sqm;
    const highPart = (sqm - 150) / sqm;
    effectiveRatePct = Number(((lowPart * 1 + highPart * 20)).toFixed(2));
  }

  const kdvTl = Math.round(value * (effectiveRatePct / 100));
  const normalTapuHarcSavedTl = Math.round(value * 0.04); // %4 tapu harcı muafiyeti

  return {
    unit_type: unitType,
    net_sqm: sqm,
    unit_value_tl: value,
    effective_kdv_pct: effectiveRatePct,
    kdv_tl: kdvTl,
    tapu_harc_tl: 0,
    belediye_harc_tl: 0,
    noter_damga_tl: 0,
    bsmv_tl: 0,
    estimated_tax_saving_tl: normalTapuHarcSavedTl,
    parking_shelter_cap_exempt_pct: 100,
  };
}

export function evaluateContractorRisk(contractor, projects = []) {
  if (!contractor) return null;
  const limits = YAMBIS_GROUP_LIMITS[contractor.yambis_group] || YAMBIS_GROUP_LIMITS.H;
  const assignedProjects = projects.filter((p) => Number(p.contractor_id) === Number(contractor.id));
  const activeAssigned = assignedProjects.filter((p) => p.stage !== 'iskan_teslim');
  const activeDistrictSqm = activeAssigned.reduce((sum, p) => sum + Number(p.new_total_sqm || 0), 0);
  const externalSqm = Number(contractor.external_active_sqm || 0);
  const activeTotalSqm = activeDistrictSqm + externalSqm;

  const kapasiteAsimSkoru =
    limits.limit_sqm === Infinity ? 0.2 : Number((activeTotalSqm / limits.limit_sqm).toFixed(2));

  let riskStatus = 'uygun';
  const riskReasons = [];
  if (kapasiteAsimSkoru > 1.5) {
    riskStatus = 'kritik';
    riskReasons.push(
      `${contractor.yambis_group} Grubu tek iş sınırı (${limits.limit_sqm.toLocaleString('tr-TR')} m²) toplam aktif portföyle ${kapasiteAsimSkoru}x aşılıyor (çoklu ruhsat / yarım kalma riski).`
    );
  } else if (kapasiteAsimSkoru > 1.0) {
    riskStatus = 'uyari';
    riskReasons.push(`Toplam aktif şantiye yükü tek ruhsat sınırının üzerine çıktı (${kapasiteAsimSkoru}x).`);
  }

  if (contractor.yambis_group === 'H') {
    riskReasons.push('H Grubu yetki belgesi iş deneyimi ve bilanço şartı olmadan alınabilmektedir; ek teminat doğrulanmalıdır.');
  }

  const officialCostTl = activeTotalSqm * OFFICIAL_UNIT_COST_3B_TL;
  const guaranteeTl = Math.round(officialCostTl * (Number(contractor.guarantee_pct || 6) / 100));
  const realMarketCostTl = activeTotalSqm * 35000;
  const realCoveragePct =
    realMarketCostTl > 0 ? Number(((guaranteeTl / realMarketCostTl) * 100).toFixed(1)) : 0;

  if (!contractor.has_bts && realCoveragePct < 5) {
    if (riskStatus === 'uygun') riskStatus = 'uyari';
    riskReasons.push(
      `Bina Tamamlama Sigortası (BTS) yok; %${contractor.guarantee_pct} banka teminatı gerçek şantiye maliyetinin yalnızca %${realCoveragePct}'ünü karşılar.`
    );
  }

  return {
    ...contractor,
    limit_label: limits.label,
    limit_tl: limits.limit_tl === Infinity ? null : limits.limit_tl,
    limit_sqm: limits.limit_sqm === Infinity ? null : limits.limit_sqm,
    assigned_project_count: assignedProjects.length,
    active_project_count: activeAssigned.length,
    active_district_sqm: activeDistrictSqm,
    active_total_sqm: activeTotalSqm,
    kapasite_asim_skoru: kapasiteAsimSkoru,
    official_guarantee_tl: guaranteeTl,
    real_coverage_pct: realCoveragePct,
    risk_status: riskStatus,
    risk_reasons: riskReasons,
  };
}

export function evaluateProjectShields(project, owners = [], contractorRisk = null) {
  const malikOwners = owners.filter((o) => o.role === 'malik');

  // 1. Arsa Payı Sapma Endeksi (APSE)
  let maxDeviation = 0;
  for (const o of malikOwners) {
    const den = Number(o.share_den) > 0 ? Number(o.share_den) : 1;
    const tapuPct = (Number(o.share_num) / den) * 100;
    const spkPct = Number(o.spk_value_share_pct ?? tapuPct);
    const diff = Math.abs(spkPct - tapuPct);
    if (diff > maxDeviation) maxDeviation = diff;
  }
  const arsePayiSapmaMax = Number(maxDeviation.toFixed(1));
  const apseAlert = arsePayiSapmaMax > 15;

  // 2. Brüt/Net Alan Kaybı (NAKO)
  const oldNet = Number(project.old_avg_net_sqm || 105);
  const newNet = Number(project.new_avg_net_sqm || 82);
  const netAreaLossPct = oldNet > 0 ? Number((((oldNet - newNet) / oldNet) * 100).toFixed(1)) : 0;

  // 3. Mansard 2026 Yargı İptal Uyarısı (İstanbul 14. İdare Mahkemesi E:2025/1697, K:2026/281)
  let mansardAlert = null;
  if (project.mansard_status === 'IPTAL_RISKI') {
    mansardAlert =
      'İstanbul 14. İdare Mahkemesi (25.02.2026, K:2026/281) Çatı Plan Notu iptali nedeniyle 06.01.2026 öncesi ruhsatı olmayan çatı bağımsız bölümlü proje askıda / revizyon gerektiriyor.';
  }

  // 4. Sözleşme & Vekaletname Tuzakları
  const contractWarnings = [];
  if (Number(project.upfront_deed_flag) === 1) {
    contractWarnings.push('TMK m. 1023 Riski: Temel atılmadan peşin arsa tapusu devri içeriyor (kademeli devir önerilir).');
  }
  if (Number(project.blanket_poa_flag) === 1) {
    contractWarnings.push('Sınırsız Vekaletname: Satış/ipotek yetkili geniş vekaletname tespit edildi.');
  }

  // 5. Emekli / Dar Gelirli Sosyal Kalkan
  const agreedShare = malikOwners
    .filter((o) => o.consensus_status === 'kabul')
    .reduce((s, o) => s + Number(o.share_num) / (Number(o.share_den) > 0 ? Number(o.share_den) : 1), 0);
  const totalShare = malikOwners.reduce(
    (s, o) => s + Number(o.share_num) / (Number(o.share_den) > 0 ? Number(o.share_den) : 1),
    0
  );
  const consensusPct = totalShare > 0 ? (agreedShare / totalShare) * 100 : 0;
  const saltCogunlukOk = consensusPct > 50.0;

  const vulnerableDissenters = malikOwners.filter(
    (o) =>
      o.consensus_status !== 'kabul' &&
      (Number(o.is_retiree) === 1 || o.income_bracket === 'LOW_2MW')
  );
  const retireeSocialShield = saltCogunlukOk && vulnerableDissenters.length > 0;

  // 6. Kiracı "Karot Suistimali" Avcısı
  const preDemolitionStages = new Set(['basvuru', 'risk_tespiti', 'kesinlesme', 'uzlasma', 'tahliye']);
  const karotAbuseAlert =
    (Number(project.evac_complete) === 1 &&
      preDemolitionStages.has(project.stage) &&
      Number(project.days_stalled || 0) >= 180) ||
    Number(project.post_evac_hookup_flag) === 1;

  // 7. Hayalet Şantiye Alarmı
  let ghostSiteLevel = 'normal';
  if (Number(project.days_stalled || 0) >= 120) ghostSiteLevel = 'kritik';
  else if (Number(project.days_stalled || 0) >= 60) ghostSiteLevel = 'uyari';

  // 8. Toprak Altı Maliyet Oranı (Yıkım + Hafriyat + İksa + Zemin)
  const totalBudget = Math.max(1, Number(project.estimated_total_budget_tl || 45000000));
  const undergroundCost = Number(project.underground_cost_tl || 9000000);
  const undergroundCostPct = Number(((undergroundCost / totalBudget) * 100).toFixed(1));

  return {
    arse_payi_sapma_max: arsePayiSapmaMax,
    apse_alert: apseAlert,
    net_area_loss_pct: netAreaLossPct,
    mansard_alert: mansardAlert,
    contract_warnings: contractWarnings,
    retiree_social_shield: retireeSocialShield,
    vulnerable_dissenter_count: vulnerableDissenters.length,
    karot_abuse_alert: karotAbuseAlert,
    ghost_site_level: ghostSiteLevel,
    underground_cost_pct: undergroundCostPct,
    contractor_overload: contractorRisk ? contractorRisk.risk_status === 'kritik' : false,
  };
}
