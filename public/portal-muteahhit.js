import {
  RISK_META,
  HAKEDIS_TRANCHES,
  RESULT_META,
  escapeHtml,
  formatTL,
  stageShort,
} from './shared.js';

const simState = {
  modelType: 'yarisi_bizden',
  segmentCost: 39000,
  totalSqm: 2400,
  unitCount: 16,
  undergroundPct: 24,
  profitPct: 20,
};

const MODEL_LABELS = {
  kat_karsiligi: 'Fark Ödemeli Kat Karşılığı',
  cost_plus: 'Maliyet + %20 Kâr (Cost-Plus)',
  yarisi_bizden: 'Yarısı Bizden + Malik Özkaynak',
};

function computeFeasibility(state) {
  const totalSqm = Math.max(1, Number(state.totalSqm || 0));
  const unitCount = Math.max(1, Number(state.unitCount || 1));
  const segmentCost = Math.max(0, Number(state.segmentCost || 0));
  const undergroundPct = Math.min(80, Math.max(0, Number(state.undergroundPct || 0)));
  const profitPct = Math.min(100, Math.max(0, Number(state.profitPct || 0)));

  const baseConstructionCost = Math.round(totalSqm * segmentCost);
  const contractorProfitTl = Math.round(baseConstructionCost * (profitPct / 100));
  const totalConstructionCost = baseConstructionCost + contractorProfitTl;
  const undergroundPreSubasmanCost = Math.round(totalConstructionCost * (undergroundPct / 100));
  const devredenKdvLockup = Math.round(totalConstructionCost * 0.19);
  const yarisiBizdenTotal = 1750000 * unitCount;

  let perOwnerGap = 0;
  let modelSummary = '';
  if (state.modelType === 'cost_plus') {
    perOwnerGap = Math.round(totalConstructionCost / unitCount);
    modelSummary =
      'Şeffaf Cost-Plus modelinde tüm yapım maliyeti + müteahhit hizmet bedeli maliklerce ödenir (Yarısı Bizden kullanılırsa daire başı tutar 1.750.000 TL düşer).';
  } else if (state.modelType === 'kat_karsiligi') {
    const netAfterEmsal = Math.round(totalConstructionCost * 0.65);
    perOwnerGap = Math.round(Math.max(0, netAfterEmsal - yarisiBizdenTotal) / unitCount);
    modelSummary =
      'Emsal artışının sınırlı olduğu parsellerde yükleniciye bırakılan ~%35 ticari/ek değer düşüldükten sonra kalan maliyet ve Yarısı Bizden paketi sonrası fark hesaplanır.';
  } else {
    perOwnerGap = Math.round(Math.max(0, totalConstructionCost - yarisiBizdenTotal) / unitCount);
    modelSummary =
      'Yarısı Bizden paketi (daire başı 875.000 TL hibe + 875.000 TL kredi = 1.750.000 TL) düşüldükten sonra maliklerin karşılayacağı nakit özkaynak açığı gösterilir.';
  }

  return {
    totalSqm,
    unitCount,
    segmentCost,
    undergroundPct,
    profitPct,
    baseConstructionCost,
    contractorProfitTl,
    totalConstructionCost,
    undergroundPreSubasmanCost,
    devredenKdvLockup,
    yarisiBizdenTotal,
    perOwnerGap,
    preSubasmanCashNeed: undergroundPreSubasmanCost + devredenKdvLockup,
    modelSummary,
  };
}

function riskStatusBadge(status) {
  if (status === 'kritik') return { cls: 'badge-danger', text: 'Kritik Kapasite / Risk' };
  if (status === 'uyari') return { cls: 'badge-warn', text: 'Dikkat / Uyarı' };
  return { cls: 'badge-ok', text: 'Uygun Kapasite' };
}

function renderContractorSelectorBar(contractors, selectedContractor, assignedProjects) {
  const optionsHtml = contractors
    .map((c) => {
      const selected = Number(c.id) === Number(selectedContractor?.id) ? 'selected' : '';
      return `<option value="${c.id}" ${selected}>${escapeHtml(c.name)} (Grup ${escapeHtml(c.yambis_group)})</option>`;
    })
    .join('');

  const statusMeta = riskStatusBadge(selectedContractor?.risk_status);

  return `
    <div class="card">
      <div class="filter-bar">
        <div class="filter-item">
          <label for="mut-contractor-select">Aktif Yüklenici Firma:</label>
          <select id="mut-contractor-select" class="form-select">
            ${optionsHtml}
          </select>
        </div>
        <div>
          <span class="meta-pill">VKN: ${escapeHtml(selectedContractor?.vkn || '-')}</span>
          <span class="meta-pill">Atanmış Dosya: ${assignedProjects.length}</span>
          <span class="badge ${statusMeta.cls}">${escapeHtml(statusMeta.text)}</span>
        </div>
      </div>
    </div>
  `;
}

function renderOzetTab(ctx, selectedContractor, assignedProjects) {
  const stages = ctx.bootstrap?.stages || [];
  const limitSqm = selectedContractor.limit_sqm;
  const limitSqmText = limitSqm ? `${Number(limitSqm).toLocaleString('tr-TR')} m²` : 'Sınırsız';
  const activeTotalSqm = Number(selectedContractor.active_total_sqm || 0);
  const activeDistrictSqm = Number(selectedContractor.active_district_sqm || 0);
  const externalSqm = Number(selectedContractor.external_active_sqm || 0);
  const score = Number(selectedContractor.kapasite_asim_skoru || 0);
  const isGroupH = selectedContractor.yambis_group === 'H';

  const activeProjects = assignedProjects.filter((p) => p.stage !== 'iskan_teslim');
  const activeBudgetTotal = activeProjects.reduce(
    (sum, p) => sum + Number(p.estimated_total_budget_tl || 0),
    0
  );
  const devredenKdvTotal = Math.round(activeBudgetTotal * 0.19);

  const gaugePct = Math.min(100, Math.round((score / 2.5) * 100));
  const gaugeColor = score > 1.5 ? '#dc2626' : score > 1.0 ? '#d97706' : '#059669';

  const alerts = [];
  if (isGroupH) {
    alerts.push(`
      <div class="alert-banner alert-danger" role="alert">
        <strong>YAMBİS Grup H Kritik Uyarısı:</strong> Deneyim ve bilanço şartsız H grubu tek ruhsat sınırı 2.101 m² olup mevcut portföy kapasite aşım skoru <strong>${score}x</strong> seviyesindedir. Çoklu parselde yarım kalma riskine karşı BTS ve nakit teminat doğrulanmalıdır.
      </div>
    `);
  }
  (selectedContractor.risk_reasons || []).forEach((reason) => {
    const cls = selectedContractor.risk_status === 'kritik' ? 'alert-danger' : 'alert-warn';
    alerts.push(`<div class="alert-banner ${cls}">${escapeHtml(reason)}</div>`);
  });

  const projectCards =
    assignedProjects.length === 0
      ? '<p class="card-hint">Bu yükleniciye atanmış ilçe dönüşüm dosyası bulunmamaktadır.</p>'
      : assignedProjects
          .map((p) => {
            const risk = RISK_META[p.risk_level] || { label: p.risk_level, badge: 'badge-neutral' };
            const undergroundPct = p.shields?.underground_cost_pct ?? 0;
            return `
              <article class="card">
                <div class="card-header">
                  <div>
                    <span class="meta-pill">${escapeHtml(p.code)}</span>
                    <h3>${escapeHtml(p.name)}</h3>
                    <p class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • ${Number(p.new_total_sqm || 0).toLocaleString('tr-TR')} m²</p>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge ${risk.badge}">${escapeHtml(risk.label)}</span>
                    <span class="badge badge-info">${escapeHtml(stageShort(stages, p.stage))}</span>
                  </div>
                </div>
                <div class="tech-grid">
                  <div class="tech-item">
                    <span>%50+1 Uzlaşma Durumu</span>
                    <strong>%${p.consensus_pct} (${p.salt_cogunluk_ok ? 'Sağlandı' : 'Bekleniyor'})</strong>
                  </div>
                  <div class="tech-item">
                    <span>Toprak Altı Maliyet</span>
                    <strong>%${undergroundPct} (Yıkım+İksa)</strong>
                  </div>
                  <div class="tech-item">
                    <span>Tahmini Proje Bütçesi</span>
                    <strong>${formatTL(p.estimated_total_budget_tl)}</strong>
                  </div>
                </div>
                <div class="drawer-save-row">
                  <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">
                    Dosyayı Aç
                  </button>
                </div>
              </article>
            `;
          })
          .join('');

  return `
    <div class="section-header">
      <div>
        <h2>YAMBİS Yetki Karnesi &amp; Portföy Riski</h2>
        <p class="section-desc">
          Yüklenici yetki grubu tek ruhsat sınırı, ilçe içi/dışı şantiye yükü, teminat yeterliliği ve %19 devreden KDV sermaye blokajı özeti.
        </p>
      </div>
    </div>

    ${alerts.join('')}

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">YAMBİS Yetki Grubu</span>
        <strong class="kpi-value">Grup ${escapeHtml(selectedContractor.yambis_group)}</strong>
        <span class="kpi-sub">Tek Ruhsat Sınırı: ${escapeHtml(limitSqmText)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Toplam Aktif İnşaat Alanı</span>
        <strong class="kpi-value">${activeTotalSqm.toLocaleString('tr-TR')} m²</strong>
        <span class="kpi-sub">İlçe: ${activeDistrictSqm.toLocaleString('tr-TR')} m² • İlçe Dışı: ${externalSqm.toLocaleString('tr-TR')} m²</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Teminat &amp; Gerçek Maliyet Karşılığı</span>
        <strong class="kpi-value">%${selectedContractor.guarantee_pct} → %${selectedContractor.real_coverage_pct}</strong>
        <span class="kpi-sub">${escapeHtml(selectedContractor.guarantee_type)} (${formatTL(selectedContractor.official_guarantee_tl)}) • BTS: ${selectedContractor.has_bts ? 'Var' : 'Yok'}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">%19 Devreden KDV Sermaye Blokajı</span>
        <strong class="kpi-value">${formatTL(devredenKdvTotal)}</strong>
        <span class="kpi-sub">Aktif bütçeler (${formatTL(activeBudgetTotal)}) üzerinden %20 girdi - %1 çıktı KDV</span>
      </div>
    </div>

    <section class="card" aria-labelledby="mut-gauge-title">
      <div class="card-header">
        <h3 id="mut-gauge-title">Kapasite Aşım Skoru Göstergesi (Tek Ruhsat Sınırına Oran)</h3>
        <span class="badge ${score > 1.5 ? 'badge-danger' : score > 1.0 ? 'badge-warn' : 'badge-ok'}">
          ${score}x Kapasite Kullanımı
        </span>
      </div>
      <div class="funnel-track" style="height:16px;" aria-hidden="true">
        <span class="funnel-bar" style="width:${gaugePct}%;background:${gaugeColor};"></span>
      </div>
      <div class="consensus-caption">
        <span>0x</span>
        <span>1.0x Tek Ruhsat Sınırı (${escapeHtml(limitSqmText)})</span>
        <span>1.5x+ Kritik Aşım</span>
      </div>
    </section>

    <section aria-labelledby="mut-assigned-title">
      <div class="section-header">
        <h3 id="mut-assigned-title">Atanmış Dönüşüm Dosyaları (${assignedProjects.length})</h3>
      </div>
      <div class="grid-2">
        ${projectCards}
      </div>
    </section>
  `;
}

function renderHakedisTab(ctx, selectedContractor, assignedProjects) {
  const slaBreachCount = assignedProjects.filter((p) => Number(p.hakedis_wait_days || 0) > 30).length;
  const totalDefaultedOwners = assignedProjects.reduce(
    (sum, p) => sum + Number(p.defaulted_owner_count || 0),
    0
  );

  const projectBlocks =
    assignedProjects.length === 0
      ? '<div class="card"><p class="card-hint">Bu yüklenici için hakediş takibi yapılacak proje bulunmuyor.</p></div>'
      : assignedProjects
          .map((p) => {
            const activeTrancheIdx = Math.max(
              0,
              HAKEDIS_TRANCHES.findIndex((t) => t.id === p.hakedis_stage)
            );
            const waitDays = Number(p.hakedis_wait_days || 0);
            const defaultedCount = Number(p.defaulted_owner_count || 0);

            const trancheCards = HAKEDIS_TRANCHES.map((tranche, idx) => {
              const isDone = idx <= activeTrancheIdx;
              const isCurrent = idx === activeTrancheIdx;
              return `
                <div class="tranche-card ${isDone ? 'is-done' : ''}">
                  <div class="section-row-between">
                    <strong>${escapeHtml(tranche.label)}</strong>
                    <span class="badge ${isCurrent ? 'badge-info' : isDone ? 'badge-ok' : 'badge-neutral'}">%${tranche.pct}</span>
                  </div>
                  <div class="card-hint">${escapeHtml(tranche.desc)}</div>
                </div>
              `;
            }).join('');

            const trancheOptions = HAKEDIS_TRANCHES.map((tranche) => {
              const sel = tranche.id === p.hakedis_stage ? 'selected' : '';
              return `<option value="${escapeHtml(tranche.id)}" ${sel}>${escapeHtml(tranche.label)} (%${tranche.pct})</option>`;
            }).join('');

            return `
              <article class="card">
                <div class="card-header">
                  <div>
                    <span class="meta-pill">${escapeHtml(p.code)}</span>
                    <h3>${escapeHtml(p.name)}</h3>
                    <p class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • İlerleme: %${Number(p.construction_pct || 0)}</p>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge ${waitDays > 30 ? 'badge-danger' : 'badge-ok'}">
                      Hakediş Bekleme: ${waitDays} gün
                    </span>
                    <span class="badge ${defaultedCount > 0 ? 'badge-warn' : 'badge-ok'}">
                      Malik Temerrüt: ${defaultedCount}
                    </span>
                    <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">
                      Dosyayı Aç
                    </button>
                  </div>
                </div>

                ${
                  waitDays > 30
                    ? `<div class="alert-banner alert-warn" role="alert"><strong>SLA Uyarısı (&gt;30 Gün):</strong> Hakediş inceleme/ödeme süresi <strong>${waitDays} gün</strong>e ulaştı. Taşeron ve malzeme nakit akışı riski oluşuyor.</div>`
                    : ''
                }
                ${
                  defaultedCount > 0
                    ? `<div class="alert-banner alert-danger"><strong>Malik Tahsilat Uyarısı:</strong> Bu dosyada <strong>${defaultedCount} malik</strong> ödeme/katılım temerrüdündedir.</div>`
                    : ''
                }

                <div class="tranche-grid">
                  ${trancheCards}
                </div>

                <form class="filter-bar" data-hakedis-form="${p.id}" style="margin-top:14px;">
                  <div class="filter-item">
                    <label for="mut-hak-stage-${p.id}">Güncel Hakediş Dilimi</label>
                    <select id="mut-hak-stage-${p.id}" name="hakedis_stage" class="form-select">
                      ${trancheOptions}
                    </select>
                  </div>
                  <div class="filter-item">
                    <label for="mut-hak-pct-${p.id}">Fiziki İnşaat İlerleme (%)</label>
                    <input
                      id="mut-hak-pct-${p.id}"
                      name="construction_pct"
                      type="number"
                      min="0"
                      max="100"
                      value="${Number(p.construction_pct || 0)}"
                      class="form-input"
                    >
                  </div>
                  <div>
                    <button type="submit" class="btn btn-primary">İlerleme &amp; Hakedişi Kaydet</button>
                  </div>
                </form>
              </article>
            `;
          })
          .join('');

  return `
    <div class="section-header">
      <div>
        <h2>4 Dilim Yarısı Bizden Hakediş &amp; Malik Tahsilatı</h2>
        <p class="section-desc">
          %0 Ruhsat ön ödemesiz sistemde Subasman (%30), Kaba (%30), Sıva (%30) ve İskân (%10) dilimlerini, 30 gün SLA gecikmelerini ve malik temerrütlerini yönetin.
        </p>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Takip Edilen Dosya</span>
        <strong class="kpi-value">${assignedProjects.length}</strong>
        <span class="kpi-sub">${escapeHtml(selectedContractor.name)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">30+ Gün SLA Gecikmeli Hakediş</span>
        <strong class="kpi-value">${slaBreachCount}</strong>
        <span class="kpi-sub">Kentsel Dönüşüm Başkanlığı onay bekleme uyarısı</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Temerrütteki Malik Sayısı</span>
        <strong class="kpi-value">${totalDefaultedOwners}</strong>
        <span class="kpi-sub">Ek özkaynak / fark ödemesi geciken malikler</span>
      </div>
    </div>

    ${projectBlocks}
  `;
}

function statusBadge(ok, okLabel, failLabel) {
  return ok
    ? `<span class="badge badge-ok">${escapeHtml(okLabel)}</span>`
    : `<span class="badge badge-danger">${escapeHtml(failLabel)}</span>`;
}

function renderAltyapiTab(ctx, selectedContractor, assignedProjects) {
  const assignedIds = new Set(assignedProjects.map((p) => Number(p.id)));
  const inspections = (ctx.bootstrap?.inspections || []).filter((i) =>
    assignedIds.has(Number(i.project_id))
  );

  const projectCards =
    assignedProjects.length === 0
      ? '<div class="card"><p class="card-hint">Bu yükleniciye atanmış şantiye dosyası bulunmuyor.</p></div>'
      : assignedProjects
          .map((p) => {
            const trafoSqm = Number(p.trafo_request_sqm || 0);
            const hasTrafoWarn = trafoSqm >= 12 && trafoSqm <= 20;
            const hasAnyTrafo = trafoSqm > 0;

            return `
              <article class="card">
                <div class="card-header">
                  <div>
                    <span class="meta-pill">${escapeHtml(p.code)}</span>
                    <h3>${escapeHtml(p.name)}</h3>
                    <p class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • ${escapeHtml(p.address)}</p>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    ${
                      hasTrafoWarn
                        ? `<span class="badge badge-warn">BEDAŞ/AYEDAŞ Trafo Uyarısı: ${trafoSqm} m² (12–20 m² alanı!)</span>`
                        : hasAnyTrafo
                        ? `<span class="badge badge-info">Trafo Talebi: ${trafoSqm} m²</span>`
                        : '<span class="badge badge-ok">Trafo Talebi Yok</span>'
                    }
                    <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">
                      Dosyayı Aç
                    </button>
                  </div>
                </div>

                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
                  ${statusBadge(Number(p.elec_cut) === 1, 'Elektrik Kesildi', 'Elektrik Kesilmedi')}
                  ${statusBadge(Number(p.water_cut) === 1, 'Su Kesildi', 'Su Kesilmedi')}
                  ${statusBadge(Number(p.gas_cut) === 1, 'Doğalgaz Mühürlü', 'Doğalgaz Açık')}
                  ${statusBadge(Number(p.asbestos_cleared) === 1, 'Asbest Onaylı', 'Asbest Bekliyor')}
                </div>

                ${
                  hasTrafoWarn
                    ? `<div class="alert-banner alert-warn"><strong>12–20 m² Trafo Alanı Uyarısı:</strong> BEDAŞ/AYEDAŞ tarafından talep edilen ${trafoSqm} m² trafo yeri zemin/otopark m² kaybı ve avan proje revizyonu gerektirebilir.</div>`
                    : ''
                }

                <div class="checklist-grid">
                  <label class="check-card" for="mut-aykome-${p.id}">
                    <input
                      type="checkbox"
                      id="mut-aykome-${p.id}"
                      data-toggle-field="aykome_ban"
                      data-project-id="${p.id}"
                      ${Number(p.aykome_ban) === 1 ? 'checked' : ''}
                    >
                    <span>AYKOME Kazı Yasağı Var</span>
                  </label>
                  <label class="check-card" for="mut-preev-${p.id}">
                    <input
                      type="checkbox"
                      id="mut-preev-${p.id}"
                      data-toggle-field="neighbor_pre_evidence_ok"
                      data-project-id="${p.id}"
                      ${Number(p.neighbor_pre_evidence_ok) === 1 ? 'checked' : ''}
                    >
                    <span>Komşu Ön Delil Tespiti Yapıldı</span>
                  </label>
                  <label class="check-card" for="mut-anchor-${p.id}">
                    <input
                      type="checkbox"
                      id="mut-anchor-${p.id}"
                      data-toggle-field="neighbor_anchor_ok"
                      data-project-id="${p.id}"
                      ${Number(p.neighbor_anchor_ok) === 1 ? 'checked' : ''}
                    >
                    <span>Komşu Ankraj Muvafakati Alındı</span>
                  </label>
                </div>

                <div class="filter-bar" style="margin-top:12px;">
                  <div class="filter-item" style="max-width:260px;">
                    <label for="mut-trafo-${p.id}">BEDAŞ/AYEDAŞ Trafo Talebi (m²)</label>
                    <input
                      id="mut-trafo-${p.id}"
                      type="number"
                      min="0"
                      max="50"
                      value="${trafoSqm}"
                      class="form-input"
                    >
                  </div>
                  <div>
                    <button type="button" class="btn btn-outline btn-sm" data-save-trafo="${p.id}">
                      Trafo Alanını Güncelle
                    </button>
                  </div>
                </div>
              </article>
            `;
          })
          .join('');

  const inspectionRows =
    inspections.length === 0
      ? '<p class="card-hint">Seçili yüklenicinin projelerine ait saha denetim tutanağı bulunmuyor.</p>'
      : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Proje</th>
                <th>Denetim Türü</th>
                <th>Denetçi</th>
                <th>Sonuç</th>
                <th>Özet</th>
              </tr>
            </thead>
            <tbody>
              ${inspections
                .map((insp) => {
                  const resMeta = RESULT_META[insp.result_status] || {
                    text: insp.result_status,
                    badge: 'badge-neutral',
                  };
                  return `
                    <tr>
                      <td>${escapeHtml(insp.inspected_at)}</td>
                      <td><strong>${escapeHtml(insp.project_code)}</strong> — ${escapeHtml(insp.project_name)}</td>
                      <td>${escapeHtml(insp.inspection_type)}</td>
                      <td>${escapeHtml(insp.inspector)}</td>
                      <td><span class="badge ${resMeta.badge}">${escapeHtml(resMeta.text)}</span></td>
                      <td>${escapeHtml(insp.summary)}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;

  return `
    <div class="section-header">
      <div>
        <h2>Altyapı Koordinasyonu, Trafo &amp; Komşu Riski</h2>
        <p class="section-desc">
          Elektrik/su/gaz/asbest kesimleri, BEDAŞ/AYEDAŞ 12–20 m² trafo alanı talepleri, AYKOME kazı yasağı ve bitişik nizam komşu muvafakatleri.
        </p>
      </div>
      <button type="button" id="btn-mut-new-inspection" class="btn btn-primary">
        + Yeni Saha Tutanağı
      </button>
    </div>

    <div class="alert-banner alert-info">
      <strong>UKOME 10:00–16:00 Dar Sokak Beton Pompası Hatırlatıcısı:</strong> İstanbul dar sokak şantiyelerinde transmikser ve beton pompası kurulumu yalnızca 10:00–16:00 arası UKOME izin penceresinde yapılmalıdır.
    </div>

    ${projectCards}

    <section class="card" aria-labelledby="mut-inspections-title">
      <div class="card-header">
        <h3 id="mut-inspections-title">Saha Denetim Tutanakları (${inspections.length})</h3>
        <span class="card-hint">${escapeHtml(selectedContractor.name)} portföyü</span>
      </div>
      ${inspectionRows}
    </section>
  `;
}

function renderFeasibilityResultsHtml(res, modelType) {
  return `
    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Toplam İnşaat Maliyeti</span>
        <strong class="kpi-value">${formatTL(res.totalConstructionCost)}</strong>
        <span class="kpi-sub">Ham Yapım: ${formatTL(res.baseConstructionCost)} + %${res.profitPct} Kâr: ${formatTL(res.contractorProfitTl)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Toprak Altı (Subasman Öncesi) Maliyet</span>
        <strong class="kpi-value">${formatTL(res.undergroundPreSubasmanCost)}</strong>
        <span class="kpi-sub">%30 1. Hakediş öncesi harcanan (%${res.undergroundPct} yıkım+hafriyat+iksa)</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">%19 Devreden KDV Nakit Blokajı</span>
        <strong class="kpi-value">${formatTL(res.devredenKdvLockup)}</strong>
        <span class="kpi-sub">%20 malzeme/taşeron KDV girdisi vs %1 konut KDV çıktısı</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Yarısı Bizden Toplam Paketi</span>
        <strong class="kpi-value">${formatTL(res.yarisiBizdenTotal)}</strong>
        <span class="kpi-sub">1.750.000 TL × ${res.unitCount} daire (875B Hibe + 875B Kredi)</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Daire Başı Özkaynak Açığı</span>
        <strong class="kpi-value">${formatTL(res.perOwnerGap)}</strong>
        <span class="kpi-sub">${escapeHtml(MODEL_LABELS[modelType] || modelType)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Subasman Öncesi Yüklenici Nakit İhtiyacı</span>
        <strong class="kpi-value">${formatTL(res.preSubasmanCashNeed)}</strong>
        <span class="kpi-sub">Toprak altı harcama + %19 devreden KDV blokajı</span>
      </div>
    </div>

    <div class="alert-banner alert-info">
      <strong>${escapeHtml(MODEL_LABELS[modelType] || modelType)}:</strong> ${escapeHtml(res.modelSummary)}
    </div>
  `;
}

function renderFizibiliteTab() {
  const res = computeFeasibility(simState);

  return `
    <div class="section-header">
      <div>
        <h2>3 Model Şantiye Maliyet &amp; Fizibilite Simülatörü</h2>
        <p class="section-desc">
          Fark Ödemeli Kat Karşılığı, Cost-Plus ve Yarısı Bizden modellerinde toprak altı maliyet, %19 KDV blokajı ve daire başı özkaynak açığını hesaplayın.
        </p>
      </div>
    </div>

    <section class="card" aria-labelledby="sim-params-title">
      <div class="card-header">
        <h3 id="sim-params-title">Şantiye &amp; Sözleşme Parametreleri</h3>
      </div>
      <div class="form-grid">
        <div>
          <label for="sim-model-type">Model Tipi</label>
          <select id="sim-model-type" class="form-select">
            <option value="kat_karsiligi" ${simState.modelType === 'kat_karsiligi' ? 'selected' : ''}>Fark Ödemeli Kat Karşılığı</option>
            <option value="cost_plus" ${simState.modelType === 'cost_plus' ? 'selected' : ''}>Maliyet + %20 Kâr (Cost-Plus)</option>
            <option value="yarisi_bizden" ${simState.modelType === 'yarisi_bizden' ? 'selected' : ''}>Yarısı Bizden + Malik Özkaynak</option>
          </select>
        </div>
        <div>
          <label for="sim-segment">Konut Segmenti</label>
          <select id="sim-segment" class="form-select">
            <option value="28000" ${Number(simState.segmentCost) === 28000 ? 'selected' : ''}>28.000 TL/m² Standart</option>
            <option value="39000" ${Number(simState.segmentCost) === 39000 ? 'selected' : ''}>39.000 TL/m² Orta-Üst</option>
            <option value="55000" ${Number(simState.segmentCost) === 55000 ? 'selected' : ''}>55.000 TL/m² Lüks/Bağdat Cad.</option>
          </select>
        </div>
        <div>
          <label for="sim-total-sqm">Yeni Toplam İnşaat Alanı (m²)</label>
          <input
            id="sim-total-sqm"
            type="number"
            min="100"
            max="200000"
            step="50"
            value="${Number(simState.totalSqm)}"
            class="form-input"
          >
        </div>
        <div>
          <label for="sim-unit-count">Daire Sayısı</label>
          <input
            id="sim-unit-count"
            type="number"
            min="1"
            max="500"
            value="${Number(simState.unitCount)}"
            class="form-input"
          >
        </div>
        <div>
          <label for="sim-underground-pct">Toprak Altı (Yıkım+Hafriyat+İksa) Oranı (%)</label>
          <input
            id="sim-underground-pct"
            type="number"
            min="0"
            max="80"
            value="${Number(simState.undergroundPct)}"
            class="form-input"
          >
        </div>
        <div>
          <label for="sim-profit-pct">Müteahhit Kâr / Hizmet Oranı (%)</label>
          <input
            id="sim-profit-pct"
            type="number"
            min="0"
            max="100"
            value="${Number(simState.profitPct)}"
            class="form-input"
          >
        </div>
      </div>
    </section>

    <section id="sim-results-panel" aria-live="polite">
      ${renderFeasibilityResultsHtml(res, simState.modelType)}
    </section>
  `;
}

function bindEvents(containerEl, ctx, selectedContractor, assignedProjects) {
  const contractorSelect = containerEl.querySelector('#mut-contractor-select');
  if (contractorSelect) {
    contractorSelect.addEventListener('change', (e) => {
      ctx.state.selectedContractorId = Number(e.target.value);
      renderMuteahhitPortal(containerEl, ctx);
    });
  }

  containerEl.querySelectorAll('[data-open-project]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.openProjectDrawer(Number(btn.dataset.openProject));
    });
  });

  containerEl.querySelectorAll('form[data-hakedis-form]').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const projectId = Number(form.dataset.hakedisForm);
      const fd = new FormData(form);
      const hakedis_stage = String(fd.get('hakedis_stage') || 'ruhsat');
      const construction_pct = Number(fd.get('construction_pct') || 0);
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      try {
        await ctx.apiFetch(`/api/projects/${projectId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            hakedis_stage,
            construction_pct,
            actor: selectedContractor?.name || 'Müteahhit Şantiye Şefi',
          }),
        });
        await ctx.refreshBootstrap();
        ctx.showToast(`İlerleme (%${construction_pct}) ve hakediş dilimi güncellendi.`);
      } catch (err) {
        ctx.showToast(err.message);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  });

  containerEl.querySelectorAll('input[data-toggle-field]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const projectId = Number(chk.dataset.projectId);
      const field = chk.dataset.toggleField;
      const nextVal = chk.checked ? 1 : 0;
      chk.disabled = true;

      try {
        await ctx.apiFetch(`/api/projects/${projectId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            [field]: nextVal,
            actor: selectedContractor?.name || 'Müteahhit Şantiye Şefi',
          }),
        });
        await ctx.refreshBootstrap();
        ctx.showToast('Altyapı / komşu saha durumu güncellendi.');
      } catch (err) {
        chk.checked = !chk.checked;
        ctx.showToast(err.message);
      } finally {
        chk.disabled = false;
      }
    });
  });

  containerEl.querySelectorAll('button[data-save-trafo]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const projectId = Number(btn.dataset.saveTrafo);
      const inputEl = containerEl.querySelector(`#mut-trafo-${projectId}`);
      const trafoSqm = Math.max(0, Number(inputEl?.value || 0));
      btn.disabled = true;

      try {
        await ctx.apiFetch(`/api/projects/${projectId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            trafo_request_sqm: trafoSqm,
            actor: selectedContractor?.name || 'Müteahhit Şantiye Şefi',
          }),
        });
        await ctx.refreshBootstrap();
        ctx.showToast(`BEDAŞ/AYEDAŞ trafo alanı (${trafoSqm} m²) kaydedildi.`);
      } catch (err) {
        ctx.showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    });
  });

  const newInspBtn = containerEl.querySelector('#btn-mut-new-inspection');
  if (newInspBtn) {
    newInspBtn.addEventListener('click', () => {
      const niProj = document.getElementById('ni-project');
      if (niProj && assignedProjects.length > 0) {
        niProj.value = String(assignedProjects[0].id);
      }
      ctx.openModal('modal-inspection');
    });
  }

  const simResultsPanel = containerEl.querySelector('#sim-results-panel');
  if (simResultsPanel) {
    const syncAndUpdateSim = () => {
      const modelEl = containerEl.querySelector('#sim-model-type');
      const segEl = containerEl.querySelector('#sim-segment');
      const sqmEl = containerEl.querySelector('#sim-total-sqm');
      const unitEl = containerEl.querySelector('#sim-unit-count');
      const underEl = containerEl.querySelector('#sim-underground-pct');
      const profitEl = containerEl.querySelector('#sim-profit-pct');

      if (modelEl) simState.modelType = modelEl.value;
      if (segEl) simState.segmentCost = Number(segEl.value || 39000);
      if (sqmEl) simState.totalSqm = Number(sqmEl.value || 0);
      if (unitEl) simState.unitCount = Number(unitEl.value || 1);
      if (underEl) simState.undergroundPct = Number(underEl.value || 0);
      if (profitEl) simState.profitPct = Number(profitEl.value || 0);

      const nextRes = computeFeasibility(simState);
      simResultsPanel.innerHTML = renderFeasibilityResultsHtml(nextRes, simState.modelType);
    };

    ['#sim-model-type', '#sim-segment', '#sim-total-sqm', '#sim-unit-count', '#sim-underground-pct', '#sim-profit-pct'].forEach(
      (sel) => {
        const el = containerEl.querySelector(sel);
        if (el) {
          el.addEventListener('input', syncAndUpdateSim);
          el.addEventListener('change', syncAndUpdateSim);
        }
      }
    );
  }
}

export function renderMuteahhitPortal(containerEl, ctx) {
  const contractors = ctx.bootstrap?.contractors || [];
  const projects = ctx.bootstrap?.projects || [];

  if (contractors.length === 0) {
    containerEl.innerHTML = `
      <div class="card">
        <h2>Yüklenici Kaydı Bulunamadı</h2>
        <p class="section-desc">Sistemde tanımlı müteahhit firma bulunmamaktadır.</p>
      </div>
    `;
    return;
  }

  let selectedContractor = contractors.find(
    (c) => Number(c.id) === Number(ctx.state.selectedContractorId)
  );
  if (!selectedContractor) {
    selectedContractor = contractors[0];
    ctx.state.selectedContractorId = selectedContractor.id;
  }

  const assignedProjects = projects.filter(
    (p) => Number(p.contractor_id) === Number(selectedContractor.id)
  );

  let tabHtml = '';
  if (ctx.activeTab === 'hakedis') {
    tabHtml = renderHakedisTab(ctx, selectedContractor, assignedProjects);
  } else if (ctx.activeTab === 'altyapi') {
    tabHtml = renderAltyapiTab(ctx, selectedContractor, assignedProjects);
  } else if (ctx.activeTab === 'fizibilite') {
    tabHtml = renderFizibiliteTab();
  } else {
    tabHtml = renderOzetTab(ctx, selectedContractor, assignedProjects);
  }

  containerEl.innerHTML = `
    ${renderContractorSelectorBar(contractors, selectedContractor, assignedProjects)}
    ${tabHtml}
  `;

  bindEvents(containerEl, ctx, selectedContractor, assignedProjects);
}
