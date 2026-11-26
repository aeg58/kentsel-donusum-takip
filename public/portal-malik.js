import {
  RISK_META,
  AID_LABEL,
  escapeHtml,
  formatTL,
  stageLabel,
  stageShort,
} from './shared.js';

const CONSENSUS_META = {
  kabul: { label: 'Uzlaşıyorum (Kabul)', short: 'Uzlaştı', badge: 'badge-ok' },
  gorusuluyor: { label: 'Görüşülüyor', short: 'Görüşülüyor', badge: 'badge-warn' },
  itiraz: { label: 'İtiraz Ediyorum', short: 'İtiraz', badge: 'badge-danger' },
};

const ZONE_LABELS = {
  riskli_yapi: 'Riskli Yapı (18 Ay Kira)',
  riskli_alan: 'Riskli Alan (48 Ay Kira)',
  rezerv_alan: 'Rezerv Alan (48 Ay Kira)',
  ibb_riskli_rezerv: 'İBB Riskli / Rezerv Alan (18–20B TL Ek Kira)',
};

const INCOME_LABELS = {
  STANDARD: 'Standart Gelir',
  MID_3MW: 'Orta Altı (≤ 3 Asgari Ücret — İBB %40/%45)',
  LOW_2MW: 'Dar Gelirli (≤ 2 Asgari Ücret — İBB %60/%65)',
};

// Keep simulator state per owner so switching tabs preserves tweaks while switching personas resets cleanly
const simStateByOwner = new Map();

function buildDefaultSimInput(owner, project) {
  const estCost = Number(project?.estimated_unit_cost_tl || owner?.project_unit_cost_tl || 3800000);
  const netSqm = Number(owner?.new_net_sqm || project?.new_avg_net_sqm || 85);
  const zone = ['riskli_yapi', 'rezerv_alan', 'ibb_riskli_rezerv'].includes(project?.zone_type)
    ? project.zone_type
    : 'riskli_yapi';

  return {
    unit_type: owner?.unit_type === 'isyeri' ? 'isyeri' : 'konut',
    unit_order: Number(owner?.unit_order || 1) >= 2 ? 2 : 1,
    occupant_type: ['MALIK', 'KIRACI', 'BOS'].includes(owner?.occupant_type)
      ? owner.occupant_type
      : owner?.role === 'kiraci'
      ? 'KIRACI'
      : 'MALIK',
    program_type: owner?.support_choice === 'KIRA_YARDIMI' ? 'KIRA_YARDIMI' : 'YARISI_BIZDEN',
    zone_type: zone,
    income_bracket: ['STANDARD', 'MID_3MW', 'LOW_2MW'].includes(owner?.income_bracket)
      ? owner.income_bracket
      : 'STANDARD',
    is_retiree: Number(owner?.is_retiree) === 1,
    pera_de: project?.pera_grade === 'D' || project?.pera_grade === 'E',
    estimated_unit_cost_tl: estCost,
    net_sqm: netSqm,
    unit_value_tl: Math.max(6500000, Math.round(estCost * 1.65)),
    annual_tufe_pct: 30,
  };
}

function getOwnerSimEntry(owner, project) {
  const key = Number(owner.id);
  if (!simStateByOwner.has(key)) {
    simStateByOwner.set(key, {
      input: buildDefaultSimInput(owner, project),
      result: null,
      loading: false,
      error: null,
    });
  }
  return simStateByOwner.get(key);
}

function formatPersonaOption(owner) {
  const projName = owner.project_name || `Proje #${owner.project_id}`;
  const roleTag =
    owner.role === 'kiraci'
      ? 'Kiracı'
      : Number(owner.is_retiree) === 1
      ? 'Emekli'
      : 'Kat Maliki';
  const alreadyTagged = owner.full_name.includes(`(${roleTag})`);
  return alreadyTagged
    ? `${owner.full_name} — ${projName}`
    : `${owner.full_name} — ${projName} (${roleTag})`;
}

function computeTapuPct(owner) {
  if (owner.role !== 'malik') return 0;
  const den = Number(owner.share_den) > 0 ? Number(owner.share_den) : 1;
  return (Number(owner.share_num || 0) / den) * 100;
}

function syncUpdatedBootstrap(ctx, res) {
  if (res && res.bootstrap) {
    ctx.state.bootstrap = res.bootstrap;
    ctx.switchTab(ctx.activeTab);
    return;
  }
  return ctx.refreshBootstrap();
}

function renderPersonaBar(owners, selectedOwner, project) {
  const risk = RISK_META[project?.risk_level] || { label: project?.risk_level || '-', badge: 'badge-neutral' };
  const roleBadge =
    selectedOwner.role === 'kiraci'
      ? '<span class="badge badge-info">Kiracı</span>'
      : Number(selectedOwner.is_retiree) === 1
      ? '<span class="badge badge-warn">Emekli Kat Maliki</span>'
      : '<span class="badge badge-ok">Kat Maliki</span>';

  return `
    <section class="card" aria-label="Vatandaş ve Hak Sahibi Profil Seçimi">
      <div class="filter-bar" style="align-items:center;">
        <div class="filter-item" style="min-width:260px;flex:2;">
          <label for="malik-persona-select">Vatandaş / Hak Sahibi Profili:</label>
          <select id="malik-persona-select" class="form-select">
            ${owners
              .map(
                (o) =>
                  `<option value="${o.id}" ${Number(o.id) === Number(selectedOwner.id) ? 'selected' : ''}>${escapeHtml(
                    formatPersonaOption(o)
                  )}</option>`
              )
              .join('')}
          </select>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:1.4;justify-content:flex-end;">
          ${roleBadge}
          <span class="meta-pill">${escapeHtml(selectedOwner.unit_label)}</span>
          ${
            project
              ? `<span class="badge ${risk.badge}">${escapeHtml(risk.label)}</span>
                 <button type="button" class="btn btn-outline btn-sm" data-open-project="${project.id}">
                   Bina Dosyasını Aç (${escapeHtml(project.code)})
                 </button>`
              : ''
          }
        </div>
      </div>
    </section>
  `;
}

function renderBinamTab(selectedOwner, project, stages) {
  const currentIdx = Math.max(
    0,
    stages.findIndex((s) => s.id === project.stage)
  );
  const currentStageLabel = stageLabel(stages, project.stage);
  const oldSqm = Number(selectedOwner.old_net_sqm || project.old_avg_net_sqm || 0);
  const newSqm = Number(selectedOwner.new_net_sqm || project.new_avg_net_sqm || 0);
  const sqmDiff = Number((oldSqm - newSqm).toFixed(1));
  const sqmLossPct = oldSqm > 0 ? Number((((oldSqm - newSqm) / oldSqm) * 100).toFixed(1)) : 0;

  const tapuPct = computeTapuPct(selectedOwner);
  const spkPct = Number(selectedOwner.spk_value_share_pct ?? tapuPct);
  const apseDiff = Number(Math.abs(spkPct - tapuPct).toFixed(1));
  const consensusMeta = CONSENSUS_META[selectedOwner.consensus_status] || CONSENSUS_META.gorusuluyor;

  const stepCards = stages
    .map((s, idx) => {
      const statusText = idx < currentIdx ? 'Tamamlandı' : idx === currentIdx ? 'Aktif Aşama' : 'Bekliyor';
      const cls = idx < currentIdx ? 'is-done' : idx === currentIdx ? 'is-current' : '';
      const badgeCls = idx < currentIdx ? 'badge-ok' : idx === currentIdx ? 'badge-info' : 'badge-neutral';
      return `
        <div class="tranche-card ${cls}" style="${idx === currentIdx ? 'border-color:var(--role-accent);background:#eff6ff;' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
            <strong style="font-size:0.82rem;">${idx + 1}. ${escapeHtml(stageShort(stages, s.id))}</strong>
            <span class="badge ${badgeCls}">${statusText}</span>
          </div>
          <div class="card-hint">${escapeHtml(s.label)}</div>
        </div>
      `;
    })
    .join('');

  const roleActionHtml =
    selectedOwner.role === 'malik'
      ? `
      <section class="card" aria-labelledby="malik-consensus-title">
        <div class="card-header">
          <div>
            <h3 id="malik-consensus-title">Uzlaşma Kararım (%50+1 Salt Çoğunluk Katılımı)</h3>
            <p class="card-hint">7471 Sayılı Kanun değişikliğiyle apartmanlarda salt çoğunluk (%50.1 arsa payı) yeterlidir.</p>
          </div>
          <span class="badge ${project.salt_cogunluk_ok ? 'badge-ok' : 'badge-warn'}">
            ${project.salt_cogunluk_ok ? '%50+1 Salt Çoğunluk Sağlandı' : 'Salt Çoğunluk Bekleniyor'}
          </span>
        </div>

        <div class="consensus-meter-wrap" style="margin-bottom:14px;">
          <div class="consensus-meter" aria-hidden="true">
            <div class="consensus-fill ${project.salt_cogunluk_ok ? 'is-ok' : ''}" style="width:${Math.min(100, project.consensus_pct)}%;"></div>
            <div class="consensus-threshold" title="%50+1 Kanuni Eşik"></div>
          </div>
          <div class="consensus-caption">
            <strong>Bina Genel Uzlaşma: %${project.consensus_pct}</strong>
            <span>Kanuni Eşik: %50.1 Arsa Payı</span>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <span class="card-hint">Mevcut Durumunuz:</span>
            <span class="badge ${consensusMeta.badge}">${escapeHtml(consensusMeta.label)}</span>
          </div>
          <div class="owner-btn-group" role="group" aria-label="Uzlaşma kararınız">
            <button type="button" class="btn-chip ${selectedOwner.consensus_status === 'kabul' ? 'is-active-ok' : ''}" data-malik-consensus="kabul">
              Uzlaşıyorum
            </button>
            <button type="button" class="btn-chip ${selectedOwner.consensus_status === 'gorusuluyor' ? 'is-active-warn' : ''}" data-malik-consensus="gorusuluyor">
              Görüşülüyor
            </button>
            <button type="button" class="btn-chip ${selectedOwner.consensus_status === 'itiraz' ? 'is-active-danger' : ''}" data-malik-consensus="itiraz">
              İtiraz Ediyorum
            </button>
          </div>
        </div>
      </section>
    `
      : `
      <section class="card" aria-labelledby="kiraci-status-title">
        <div class="card-header">
          <h3 id="kiraci-status-title">6306 Kapsamında Kiracı Tahliye &amp; Tebligat Durumu</h3>
          <span class="badge ${Number(selectedOwner.evacuated) === 1 ? 'badge-warn' : 'badge-info'}">
            ${Number(selectedOwner.evacuated) === 1 ? 'Tahliye Edildi' : 'İkamet Devam Ediyor'}
          </span>
        </div>
        <div class="alert-banner ${Number(selectedOwner.evacuated) === 1 ? 'alert-warn' : 'alert-info'}">
          ${
            Number(selectedOwner.evacuated) === 1
              ? 'Kaydınızda tahliye işlemi tamamlanmış görünüyor. Bina hâlâ yıkılmadıysa ve yeni abonelik açıldıysa TBK m. 355 kapsamında tazminat hakkınız doğabilir.'
              : '6306 Sayılı Kanun kapsamında muhtarlık/e-Devlet 15 günlük askı ve resmi yazılı tahliye tebligatı olmadan yalnızca sözlü baskıyla tahliye zorunluluğunuz yoktur. Resmi tebligatta tek seferde azami 90 gün tahliye süresi tanınır.'
          }
        </div>
        <div class="tech-grid">
          <div class="tech-item">
            <span>Tahliye Desteği (Yarısı Bizden)</span>
            <strong>${formatTL(125000)} (Kiracıya Tek Seferlik)</strong>
          </div>
          <div class="tech-item">
            <span>Klasik Kira Yardımı (m. 16/7)</span>
            <strong>${formatTL(16000)} (Tek Seferlik Taşınma)</strong>
          </div>
          <div class="tech-item">
            <span>Altyapı Kesim Durumu</span>
            <strong>${project.cutoffs_ready ? 'Elektrik/Su/Gaz/Asbest Tamam' : 'Kesimler Bekleniyor'}</strong>
          </div>
        </div>
      </section>
    `;

  return `
    <div class="section-header">
      <div>
        <h2>Binam, Süreç &amp; Net Alanım</h2>
        <p class="section-desc">
          ${escapeHtml(project.code)} • ${escapeHtml(project.name)} — ${escapeHtml(project.district)} / ${escapeHtml(project.mahalle)} (Ada ${escapeHtml(project.ada)} / Parsel ${escapeHtml(project.parsel)})
        </p>
      </div>
      <span class="badge badge-info">${escapeHtml(currentStageLabel)}</span>
    </div>

    <section class="card" aria-labelledby="binam-stage-title">
      <div class="card-header">
        <h3 id="binam-stage-title">9 Aşamalı Kentsel Dönüşüm İlerlemesi</h3>
        <span class="card-hint">Adım ${currentIdx + 1} / ${stages.length} • Güncelleme: ${escapeHtml(project.updated_at || '-')}</span>
      </div>
      <div class="mini-stepper" style="margin-bottom:12px;" aria-label="9 aşamalı süreç çubuğu">
        ${stages
          .map((s, idx) => {
            const cls = idx < currentIdx ? 'is-done' : idx === currentIdx ? 'is-current' : '';
            return `<div class="step-dot ${cls}" title="${escapeHtml(s.label)}"></div>`;
          })
          .join('')}
      </div>
      <div class="tranche-grid">
        ${stepCards}
      </div>
    </section>

    <section class="card" aria-labelledby="binam-deadlines-title">
      <div class="card-header">
        <h3 id="binam-deadlines-title">6306 Kanuni Süreler &amp; Tebligat Takvimi</h3>
        <span class="meta-pill">Son Tarih: ${escapeHtml(project.deadline_date || 'Belirlenmedi')}</span>
      </div>
      <div class="kpi-grid" style="margin-bottom:0;">
        <div class="kpi-card">
          <span class="kpi-label">Tahliye Süresi (6306 / 7471)</span>
          <span class="kpi-value">90 gün</span>
          <span class="kpi-sub">90 gün tek seferde tahliye süresi; ek süre verilmeden mühürleme ve elektrik/su/gaz kesimi uygulanır.</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Tebligat &amp; Askı İlanı</span>
          <span class="kpi-value">15 gün</span>
          <span class="kpi-sub">15 gün muhtarlık/e-Devlet askısı; riskli yapı tespitine itiraz ve %50+1 karar tutanağı ilanı bu sürede başlar.</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Altyapı &amp; Asbest Kontrolü</span>
          <span class="kpi-value">${project.cutoffs_ready ? 'Hazır' : 'Eksik'}</span>
          <span class="kpi-sub">Elektrik: ${project.elec_cut ? 'Kesildi' : 'Açık'} • Su: ${project.water_cut ? 'Kesildi' : 'Açık'} • Gaz: ${project.gas_cut ? 'Mühürlü' : 'Açık'} • Asbest: ${project.asbestos_cleared ? 'Onaylı' : 'Bekliyor'}</span>
        </div>
      </div>
    </section>

    <div class="grid-2">
      <section class="card" aria-labelledby="binam-nako-title">
        <div class="card-header">
          <h3 id="binam-nako-title">Net Alan Kaybı Kartı (NAKO)</h3>
          <span class="badge ${sqmLossPct >= 20 ? 'badge-warn' : 'badge-info'}">-%${sqmLossPct} Kayıp</span>
        </div>
        <div class="tech-grid" style="margin-bottom:10px;">
          <div class="tech-item">
            <span>Eski Net Alanınız</span>
            <strong>${oldSqm} m²</strong>
          </div>
          <div class="tech-item">
            <span>Yeni Net Alanınız</span>
            <strong>${newSqm} m²</strong>
          </div>
          <div class="tech-item">
            <span>Net Fark (NAKO)</span>
            <strong>${sqmDiff > 0 ? `-${sqmDiff}` : `+${Math.abs(sqmDiff)}`} m² (-%${sqmLossPct})</strong>
          </div>
        </div>
        <p class="card-hint" style="margin:0;">
          Bina ortalaması: ${project.old_avg_net_sqm} m² → ${project.new_avg_net_sqm} m² (-%${project.shields?.net_area_loss_pct || 0}). Otopark, yangın merdiveni, asansör ve şaft yönetmelikleri nedeniyle yeni net m² küçülebilmektedir.
        </p>
      </section>

      <section class="card" aria-labelledby="binam-share-title">
        <div class="card-header">
          <h3 id="binam-share-title">Tapu Arsa Payı vs. SPK Değer Payı</h3>
          <span class="badge ${apseDiff > 15 ? 'badge-danger' : 'badge-ok'}">
            ${selectedOwner.role === 'malik' ? `Sapma: %${apseDiff}` : 'Kiracı Birimi'}
          </span>
        </div>
        ${
          selectedOwner.role === 'malik'
            ? `
            <div class="tech-grid" style="margin-bottom:10px;">
              <div class="tech-item">
                <span>Tapu Arsa Payı</span>
                <strong>${selectedOwner.share_num}/${selectedOwner.share_den} (%${tapuPct.toFixed(1)})</strong>
              </div>
              <div class="tech-item">
                <span>SPK Değer Payı</span>
                <strong>%${spkPct.toFixed(1)}</strong>
              </div>
              <div class="tech-item">
                <span>Sapma (APSE)</span>
                <strong>%${apseDiff}</strong>
              </div>
            </div>
            ${
              apseDiff > 15
                ? `<div class="alert-banner alert-danger" style="margin-bottom:0;">Arsa payınız ile SPK şerefiye değer payınız arasında %${apseDiff} (&gt;%15) fark var (Yargıtay 5. HD Arsa Payı Düzeltme Davası riski).</div>`
                : `<p class="card-hint" style="margin:0;">Tapu arsa payınız ile SPK değerleme payınız dengeli aralıktadır (&le;%15 sapma).</p>`
            }
          `
            : `
            <div class="tech-grid">
              <div class="tech-item"><span>Bağımsız Bölüm</span><strong>${escapeHtml(selectedOwner.unit_label)}</strong></div>
              <div class="tech-item"><span>Fiili Oturan</span><strong>Kiracı</strong></div>
              <div class="tech-item"><span>Tapu Payı</span><strong>Malik Üzerinde</strong></div>
            </div>
          `
        }
      </section>
    </div>

    ${roleActionHtml}
  `;
}

function renderSimResultsHtml(simResult) {
  if (!simResult) {
    return `<div class="alert-banner alert-info">Simülasyon sonuçları hesaplanıyor...</div>`;
  }
  const { support, loanSchedule, kdvAndFees } = simResult;
  const evacText =
    support.evac_owner_tl > 0
      ? `Malik: ${formatTL(support.evac_owner_tl)}`
      : support.evac_tenant_tl > 0
      ? `Kiracı: ${formatTL(support.evac_tenant_tl)}`
      : '0 TL (Boş Birim / Klasik)';

  const ministryRentText =
    support.ministry_rent_total_tl > 0
      ? support.ministry_rent_monthly_tl > 0
        ? `${formatTL(support.ministry_rent_monthly_tl)}/ay × ${support.ministry_rent_months} ay = ${formatTL(support.ministry_rent_total_tl)}`
        : `${formatTL(support.ministry_rent_total_tl)} (Tek Seferlik)`
      : '0 TL (m. 16/7)';

  const yearsRows = (loanSchedule.years || [])
    .map(
      (y) => `
      <tr>
        <td><strong>${escapeHtml(y.year_label)}</strong></td>
        <td>%${y.index_rate_pct}</td>
        <td><strong>${formatTL(y.monthly_tl)}</strong></td>
        <td>${formatTL(y.yearly_paid_tl)}</td>
        <td>${formatTL(y.remaining_end_tl)}</td>
      </tr>
    `
    )
    .join('');

  return `
    ${
      support.conflict_warning
        ? `<div class="alert-banner alert-warn" role="status">${escapeHtml(support.conflict_warning)}</div>`
        : ''
    }

    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Bakanlık Yapım Hibesi</span>
        <span class="kpi-value">${formatTL(support.grant_tl)}</span>
        <span class="kpi-sub">${support.unit_type === 'isyeri' ? 'İşyeri' : 'Konut'} • ${support.unit_order}. Birim</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Bakanlık 10 Yıl Kredi</span>
        <span class="kpi-value">${formatTL(support.loan_tl)}</span>
        <span class="kpi-sub">Toplam Bakanlık Desteği: ${formatTL(support.construction_support_tl)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">125.000 TL Tahliye Yönlendirmesi</span>
        <span class="kpi-value">${formatTL(support.evac_owner_tl || support.evac_tenant_tl)}</span>
        <span class="kpi-sub">${escapeHtml(evacText)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Bakanlık Kira Yardımı</span>
        <span class="kpi-value">${formatTL(support.ministry_rent_total_tl)}</span>
        <span class="kpi-sub">${escapeHtml(ministryRentText)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">İBB / KİPTAŞ Ek Hibe (%${support.ibb_subsidy_pct})</span>
        <span class="kpi-value">${formatTL(support.ibb_subsidy_tl)}</span>
        <span class="kpi-sub">İBB Aylık Ek Kira: ${formatTL(support.ibb_monthly_rent_tl)}/ay</span>
      </div>
      <div class="kpi-card" style="border-left-color:#dc2626;">
        <span class="kpi-label">Vatandaş Net Özkaynak Açığı</span>
        <span class="kpi-value">${formatTL(support.owner_out_of_pocket_gap_tl)}</span>
        <span class="kpi-sub">Tahmini Yapım Maliyeti: ${formatTL(support.estimated_unit_cost_tl)}</span>
      </div>
    </div>

    <div class="grid-2">
      <section class="card" aria-labelledby="sim-kdv-title">
        <div class="card-header">
          <h3 id="sim-kdv-title">KDV &amp; 6306 Harç Muafiyetleri</h3>
          <span class="badge badge-ok">Efektif KDV: %${kdvAndFees.effective_kdv_pct}</span>
        </div>
        <div class="tech-grid" style="margin-bottom:10px;">
          <div class="tech-item">
            <span>Hesaplanan KDV (${kdvAndFees.net_sqm} m²)</span>
            <strong>${formatTL(kdvAndFees.kdv_tl)}</strong>
          </div>
          <div class="tech-item">
            <span>Tapu Harcı (%4 Muaf)</span>
            <strong>${formatTL(kdvAndFees.tapu_harc_tl)}</strong>
          </div>
          <div class="tech-item">
            <span>Noter / Damga / Belediye / BSMV</span>
            <strong>${formatTL(kdvAndFees.noter_damga_tl + kdvAndFees.belediye_harc_tl + kdvAndFees.bsmv_tl)}</strong>
          </div>
        </div>
        <p class="card-hint" style="margin:0;">
          Konutta ilk 150 m² için <strong>%1 KDV</strong>, 150 m² üzeri kısım için marjinal <strong>%20 KDV</strong>; işyerinde %20 KDV uygulanır. Tapu/belediye/noter harcı <strong>0 TL</strong> olup tahmini tapu harcı tasarrufunuz <strong>${formatTL(kdvAndFees.estimated_tax_saving_tl)}</strong>, otopark/sığınak kapasite artışı harç muafiyeti <strong>%${kdvAndFees.parking_shelter_cap_exempt_pct}</strong>'dür.
        </p>
      </section>

      <section class="card" aria-labelledby="sim-loan-summary-title">
        <div class="card-header">
          <h3 id="sim-loan-summary-title">10 Yıl Kredi Geri Ödeme Özeti</h3>
          <span class="badge badge-info">2 Yıl Ödemesiz</span>
        </div>
        <div class="tech-grid" style="margin-bottom:10px;">
          <div class="tech-item">
            <span>Kredi Anaparası</span>
            <strong>${formatTL(loanSchedule.loan_tl)}</strong>
          </div>
          <div class="tech-item">
            <span>3. Yıl Aylık Taksit (%0 Faiz)</span>
            <strong>${formatTL(loanSchedule.first_year_monthly_tl)}</strong>
          </div>
          <div class="tech-item">
            <span>10 Yıl Toplam Geri Ödeme</span>
            <strong>${formatTL(loanSchedule.total_repayment_tl)}</strong>
          </div>
        </div>
        <p class="card-hint" style="margin:0;">
          Yapı ruhsatı sonrası ilk <strong>${loanSchedule.grace_months} ay (2 yıl) ödemesiz</strong>, 3. yıl %0 faiz, 4–12. yıllar yıllık TÜFE'nin yarısı (%${(Number(loanSchedule.annual_tufe_pct || 0) / 2).toFixed(1)}) oranında güncellenir.
        </p>
      </section>
    </div>

    <section class="card" aria-labelledby="sim-schedule-title">
      <div class="card-header">
        <h3 id="sim-schedule-title">10 Yıllık Kredi Ödeme Planı (TÜFE/2 Endeksli)</h3>
        <span class="card-hint">2 yıl ödemesiz + 3. yıl %0 faiz + 4–12. yıl TÜFE/2</span>
      </div>
      ${
        loanSchedule.years && loanSchedule.years.length > 0
          ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Dönem</th>
                  <th>Yıllık Güncelleme (TÜFE/2)</th>
                  <th>Aylık Taksit</th>
                  <th>Yıllık Ödenen</th>
                  <th>Yıl Sonu Kalan Anapara</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Ruhsat + 1–2. Yıl (24 Ay)</strong></td>
                  <td>%0 (Ödemesiz)</td>
                  <td><strong>0 TL</strong></td>
                  <td>0 TL</td>
                  <td>${formatTL(loanSchedule.loan_tl)}</td>
                </tr>
                ${yearsRows}
              </tbody>
            </table>
          </div>
        `
          : `<p class="card-hint" style="margin:0;">Seçili pakette Bakanlık kredisi kullanılmadığı için (0 TL kredi) geri ödeme takvimi oluşmamaktadır.</p>`
      }
    </section>
  `;
}

function renderDestekTab(selectedOwner, project, simEntry) {
  const pkg = selectedOwner.support_summary || {};
  const isYarisi = selectedOwner.support_choice === 'YARISI_BIZDEN';
  const sim = simEntry.input;

  return `
    <div class="section-header">
      <div>
        <h2>Yarısı Bizden, Kira Yardımı &amp; 10 Yıl Kredi Hesaplayıcı</h2>
        <p class="section-desc">
          ${escapeHtml(selectedOwner.full_name)} (${escapeHtml(selectedOwner.unit_label)}) için canlı m. 16/7 tercihi ve kişisel finansman simülasyonu
        </p>
      </div>
      <span class="badge ${isYarisi ? 'badge-info' : 'badge-warn'}">
        Aktif Tercih: ${isYarisi ? 'Yarısı Bizden' : 'Klasik Kira Yardımı'}
      </span>
    </div>

    <section class="card" aria-labelledby="m167-title">
      <div class="card-header">
        <div>
          <h3 id="m167-title">6306 Uygulama Yön. m. 16/7 — Canlı Tercih &amp; Çakışma Yönetimi</h3>
          <p class="card-hint">Bu bölümdeki seçiminiz kaydınıza anında işlenir.</p>
        </div>
        <span class="meta-pill">Yardım Durumu: ${escapeHtml(AID_LABEL[selectedOwner.rent_aid_status]?.text || selectedOwner.rent_aid_status)}</span>
      </div>

      <div class="alert-banner alert-warn" role="note">
        <strong>6306 Uygulama Yön. m. 16/7 Kuralı:</strong> Yarısı Bizden paketi (<strong>125.000 TL</strong> tahliye desteği + hibe/kredi) ile aylık <strong>8.000 TL</strong> Bakanlık kira yardımı (riskli yapıda 18 ay / rezerv alanda 48 ay; kiracıda <strong>16.000 TL</strong> tek seferlik) aynı bağımsız bölümde aynı anda alınamaz.
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px;">
        <button
          type="button"
          class="btn ${isYarisi ? 'btn-primary' : 'btn-outline'}"
          data-support-choice="YARISI_BIZDEN"
          aria-pressed="${isYarisi ? 'true' : 'false'}"
        >
          Yarısı Bizden (125.000 TL Tahliye + Hibe/Kredi, 0 TL Kira)
        </button>
        <button
          type="button"
          class="btn ${!isYarisi ? 'btn-primary' : 'btn-outline'}"
          data-support-choice="KIRA_YARDIMI"
          aria-pressed="${!isYarisi ? 'true' : 'false'}"
        >
          Klasik Kira Yardımı (${selectedOwner.role === 'kiraci' ? '16.000 TL Tek Seferlik' : '8.000 TL/ay × 18 veya 48 ay'})
        </button>
      </div>

      <div class="tech-grid">
        <div class="tech-item">
          <span>Kayıtlı Hibe / Kredi</span>
          <strong>${formatTL(pkg.grant_tl)} Hibe + ${formatTL(pkg.loan_tl)} Kredi</strong>
        </div>
        <div class="tech-item">
          <span>Tahliye / Bakanlık Kira</span>
          <strong>${
            isYarisi
              ? `${formatTL(pkg.evac_owner_tl || pkg.evac_tenant_tl)} Tahliye (0 TL Aylık Kira)`
              : `${formatTL(pkg.ministry_rent_total_tl)} (${pkg.ministry_rent_monthly_tl ? `${formatTL(pkg.ministry_rent_monthly_tl)}/ay × ${pkg.ministry_rent_months} ay` : 'Tek Seferlik'})`
          }</strong>
        </div>
        <div class="tech-item">
          <span>İBB Ek Hibe &amp; Özkaynak Açığı</span>
          <strong>${formatTL(pkg.ibb_subsidy_tl)} İBB (%${pkg.ibb_subsidy_pct || 0}) • Açık: ${formatTL(pkg.owner_out_of_pocket_gap_tl)}</strong>
        </div>
      </div>
    </section>

    <section class="card" aria-labelledby="sim-form-title">
      <div class="card-header">
        <div>
          <h3 id="sim-form-title">Kişisel Finansman, İBB Hibe, KDV &amp; TÜFE/2 Simülatörü</h3>
          <p class="card-hint">Parametreleri değiştirip kendi daireniz veya dükkanınız için 10 yıllık geri ödeme ve KDV hesabını test edin.</p>
        </div>
      </div>

      <form id="malik-sim-form" style="margin-bottom:16px;">
        <div class="form-grid">
          <div>
            <label for="sim-unit-type">Birim Türü</label>
            <select id="sim-unit-type" name="unit_type" class="form-select">
              <option value="konut" ${sim.unit_type === 'konut' ? 'selected' : ''}>Konut</option>
              <option value="isyeri" ${sim.unit_type === 'isyeri' ? 'selected' : ''}>İşyeri / Dükkan</option>
            </select>
          </div>
          <div>
            <label for="sim-unit-order">Sıra</label>
            <select id="sim-unit-order" name="unit_order" class="form-select">
              <option value="1" ${Number(sim.unit_order) === 1 ? 'selected' : ''}>1. Birim</option>
              <option value="2" ${Number(sim.unit_order) >= 2 ? 'selected' : ''}>2. ve Sonraki Birim</option>
            </select>
          </div>
          <div>
            <label for="sim-occupant-type">Fiili Oturan</label>
            <select id="sim-occupant-type" name="occupant_type" class="form-select">
              <option value="MALIK" ${sim.occupant_type === 'MALIK' ? 'selected' : ''}>MALİK (Ev Sahibi Oturuyor)</option>
              <option value="KIRACI" ${sim.occupant_type === 'KIRACI' ? 'selected' : ''}>KİRACI (Kiracı Oturuyor)</option>
              <option value="BOS" ${sim.occupant_type === 'BOS' ? 'selected' : ''}>BOŞ (Daire Boş)</option>
            </select>
          </div>
          <div>
            <label for="sim-program-type">Tercih</label>
            <select id="sim-program-type" name="program_type" class="form-select">
              <option value="YARISI_BIZDEN" ${sim.program_type === 'YARISI_BIZDEN' ? 'selected' : ''}>Yarısı Bizden (Hibe + Kredi + 125B)</option>
              <option value="KIRA_YARDIMI" ${sim.program_type === 'KIRA_YARDIMI' ? 'selected' : ''}>Kira Yardımı (8.000 TL/ay veya 16B)</option>
            </select>
          </div>
          <div>
            <label for="sim-zone-type">Alan Tipi</label>
            <select id="sim-zone-type" name="zone_type" class="form-select">
              ${Object.entries(ZONE_LABELS)
                .filter(([k]) => k !== 'riskli_alan')
                .map(
                  ([val, label]) =>
                    `<option value="${val}" ${sim.zone_type === val ? 'selected' : ''}>${escapeHtml(label)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div>
            <label for="sim-income-bracket">Hane Geliri</label>
            <select id="sim-income-bracket" name="income_bracket" class="form-select">
              ${Object.entries(INCOME_LABELS)
                .map(
                  ([val, label]) =>
                    `<option value="${val}" ${sim.income_bracket === val ? 'selected' : ''}>${escapeHtml(label)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div>
            <label for="sim-unit-cost">Tahmini Yapım Maliyeti (TL)</label>
            <input id="sim-unit-cost" name="estimated_unit_cost_tl" type="number" min="0" step="50000" class="form-input" value="${Number(sim.estimated_unit_cost_tl)}">
          </div>
          <div>
            <label for="sim-net-sqm">Yeni Net m²</label>
            <input id="sim-net-sqm" name="net_sqm" type="number" min="15" max="500" step="1" class="form-input" value="${Number(sim.net_sqm)}">
          </div>
          <div>
            <label for="sim-tufe-pct">Yıllık TÜFE Varsayımı (%)</label>
            <input id="sim-tufe-pct" name="annual_tufe_pct" type="number" min="0" max="150" step="1" class="form-input" value="${Number(sim.annual_tufe_pct)}">
          </div>
          <div>
            <label for="sim-unit-value">Tahmini Yeni Birim Değeri (TL)</label>
            <input id="sim-unit-value" name="unit_value_tl" type="number" min="500000" step="100000" class="form-input" value="${Number(sim.unit_value_tl)}">
          </div>
          <div>
            <label class="check-card" for="sim-is-retiree">
              <input id="sim-is-retiree" name="is_retiree" type="checkbox" ${sim.is_retiree ? 'checked' : ''}>
              <span>Emekli mi? (+%5 İBB Hibe &amp; Ek Kira)</span>
            </label>
          </div>
          <div>
            <label class="check-card" for="sim-pera-de">
              <input id="sim-pera-de" name="pera_de" type="checkbox" ${sim.pera_de ? 'checked' : ''}>
              <span>PERA D/E Sınıfı mı? (İBB Riskli Bina Kirası)</span>
            </label>
          </div>
        </div>
        <div class="drawer-save-row">
          <button type="submit" class="btn btn-primary">Simülasyonu Hesapla</button>
        </div>
      </form>

      <div id="malik-sim-results">
        ${renderSimResultsHtml(simEntry.result)}
      </div>
    </section>
  `;
}

function renderKalkanTab(selectedOwner, project, contractor) {
  const sh = project.shields || {};
  const isGroupH = contractor?.yambis_group === 'H';
  const isOverloaded = contractor?.risk_status === 'kritik' || contractor?.risk_status === 'uyari';
  const noBts = contractor ? !contractor.has_bts : false;
  const contractorHasWarning = isGroupH || isOverloaded || noBts;

  const upfrontDeed = Number(project.upfront_deed_flag) === 1;
  const blanketPoa = Number(project.blanket_poa_flag) === 1;
  const mansardRisk = project.mansard_status === 'IPTAL_RISKI';

  const isVulnerable = Number(selectedOwner.is_retiree) === 1 || selectedOwner.income_bracket === 'LOW_2MW';
  const suknaRequested = Number(selectedOwner.sukna_requested) === 1;
  const karotAlert = Boolean(sh.karot_abuse_alert);

  return `
    <div class="section-header">
      <div>
        <h2>Hukuki &amp; Sosyal Koruma Kalkanı</h2>
        <p class="section-desc">
          ${escapeHtml(project.name)} ve ${escapeHtml(selectedOwner.full_name)} için YAMBİS, sözleşme, emekli sükna ve kiracı koruma denetimi
        </p>
      </div>
      <span class="badge ${contractorHasWarning || upfrontDeed || blanketPoa || karotAlert ? 'badge-danger' : 'badge-ok'}">
        ${contractorHasWarning || upfrontDeed || blanketPoa || karotAlert ? 'Dikkat Gerektiren Riskler Var' : 'Temel Kalkanlar Uygun'}
      </span>
    </div>

    <section class="card" aria-labelledby="kalkan-yambis-title">
      <div class="card-header">
        <h3 id="kalkan-yambis-title">Müteahhit Güven &amp; YAMBİS Uyarısı</h3>
        ${
          contractor
            ? `<span class="badge ${
                contractor.risk_status === 'kritik'
                  ? 'badge-danger'
                  : contractor.risk_status === 'uyari'
                  ? 'badge-warn'
                  : 'badge-ok'
              }">YAMBİS Grup ${escapeHtml(contractor.yambis_group)}</span>`
            : `<span class="badge badge-neutral">Yüklenici Atanmadı</span>`
        }
      </div>

      ${
        contractor
          ? `
          <div class="tech-grid" style="margin-bottom:10px;">
            <div class="tech-item">
              <span>Yüklenici Firma</span>
              <strong>${escapeHtml(contractor.name)}</strong>
            </div>
            <div class="tech-item">
              <span>YAMBİS Yetki Sınıfı</span>
              <strong>${escapeHtml(contractor.limit_label)}</strong>
            </div>
            <div class="tech-item">
              <span>Aktif Şantiye Yükü</span>
              <strong>${Number(contractor.active_total_sqm || 0).toLocaleString('tr-TR')} m² (${contractor.kapasite_asim_skoru}x)</strong>
            </div>
            <div class="tech-item">
              <span>Bina Tamamlama Sigortası (BTS)</span>
              <strong>${contractor.has_bts ? 'Var (Tam Güvence)' : 'YOK (Riskli)'}</strong>
            </div>
            <div class="tech-item">
              <span>Teminat Oranı / Gerçek Karşılık</span>
              <strong>%${contractor.guarantee_pct} (%${contractor.real_coverage_pct} gerçek piyasa)</strong>
            </div>
            <div class="tech-item">
              <span>Ortalama Gecikme</span>
              <strong>${contractor.avg_delay_months} ay (${contractor.completed_projects} teslim)</strong>
            </div>
          </div>

          ${
            contractorHasWarning
              ? `<div class="alert-banner ${isGroupH || contractor.risk_status === 'kritik' ? 'alert-danger' : 'alert-warn'}" style="margin-bottom:0;">
                  <strong>Yüklenici Güven Uyarısı:</strong>
                  ${
                    (contractor.risk_reasons || []).length > 0
                      ? contractor.risk_reasons.map((r) => escapeHtml(r)).join(' ')
                      : 'Müteahhit yetki sınıfı, aktif şantiye yükü veya BTS eksikliği nedeniyle ek banka teminatı ve hakediş kontrolü talep edin.'
                  }
                </div>`
              : `<div class="alert-banner alert-ok" style="margin-bottom:0;">Yüklenici YAMBİS kapasitesi ve Bina Tamamlama Sigortası (BTS) koruma kriterlerini karşılıyor.</div>`
          }
        `
          : `<div class="alert-banner alert-info" style="margin-bottom:0;">Bu bina için henüz YAMBİS kayıtlı yüklenici firma atanmamıştır. Sözleşme öncesi mutlaka YAMBİS yetki grubu ve BTS sorgulayın.</div>`
      }
    </section>

    <section class="card" aria-labelledby="kalkan-contract-title">
      <div class="card-header">
        <h3 id="kalkan-contract-title">Sözleşme &amp; İmar Tuzakları</h3>
        <span class="card-hint">TMK m. 1023 • Vekaletname • 2026 Çatı Plan Notu</span>
      </div>

      ${
        upfrontDeed
          ? `<div class="alert-banner alert-danger"><strong>TMK m. 1023 Peşin Tapu Devri Tuzağı:</strong> Bu projede temel atılmadan / kat irtifakı kurulmadan peşin tapu devri bayrağı aktif. Müteahhit borcu veya üçüncü kişiye satış halinde arsa payınızı geri alamayabilirsiniz; mutlaka inşaat ilerlemesine bağlı kademeli devir şartı koyun.</div>`
          : `<div class="alert-banner alert-ok">Peşin Tapu Devri (TMK m. 1023) Riski: Tespit edilmedi.</div>`
      }

      ${
        blanketPoa
          ? `<div class="alert-banner alert-danger"><strong>Sınırsız / Geniş Vekaletname Uyarısı:</strong> Satış, ipotek ve devir yetkisi içeren geniş kapsamlı vekaletname bayrağı açık! Vekaletnameyi yalnızca ruhsat, abonelik ve kat irtifakı işlemleriyle sınırlandırın.</div>`
          : `<div class="alert-banner alert-ok">Geniş Vekaletname Tuzağı: Tespit edilmedi.</div>`
      }

      ${
        mansardRisk
          ? `<div class="alert-banner alert-warn" style="margin-bottom:0;"><strong>2026 Çatı Plan Notu İptal Riski:</strong> İstanbul 14. İdare Mahkemesi (25.02.2026, E:2025/1697, K:2026/281) kararı ile çatı katında bağımsız bölüm oluşturan plan notu iptal edilmiştir. 06.01.2026 öncesi ruhsatı olmayan projelerde metrekare ve paylaşım revizyonu zorunludur.</div>`
          : `<div class="alert-banner alert-ok" style="margin-bottom:0;">2026 Çatı Plan Notu (Mansard) İptal Riski: Bu proje etkilenmiyor (${escapeHtml(project.mansard_status || 'YOK')}).</div>`
      }
    </section>

    <div class="grid-2">
      <section class="card" aria-labelledby="kalkan-retiree-title">
        <div class="card-header">
          <h3 id="kalkan-retiree-title">Emekli &amp; Dar Gelirli Sosyal Kalkan</h3>
          <span class="badge ${suknaRequested ? 'badge-ok' : isVulnerable ? 'badge-warn' : 'badge-info'}">
            ${suknaRequested ? 'Sükna Talebi Aktif' : isVulnerable ? 'Öncelikli Koruma' : 'İsteğe Bağlı Hak'}
          </span>
        </div>
        <p class="field-help">
          %50+1 salt çoğunluk sağlandığında ödeme gücü olmayan emekli veya dar gelirli maliklerin hisseleri açık artırmada satılabilmektedir. <strong>Hazine Paydaşlığı &amp; Ömür Boyu Sükna (Oturma) Hakkı</strong> ile payınız kamu güvencesine geçer ve ömür boyu evinizde oturma hakkınız korunarak zorla yerinden edilmeniz önlenir.
        </p>
        ${
          selectedOwner.role === 'kiraci'
            ? `<div class="alert-banner alert-info" style="margin-bottom:0;">Sükna hakkı tapu malikleri içindir; kiracı olarak aşağıdaki Kiracı Koruma Kalkanı haklarından yararlanabilirsiniz.</div>`
            : suknaRequested
            ? `<div class="alert-banner alert-ok" style="margin-bottom:0;">Hazine Paydaşlığı &amp; Ömür Boyu Sükna Hakkı talebiniz belediye ve Kentsel Dönüşüm Başkanlığı kayıtlarına işlendi.</div>`
            : `
              <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
                <span class="card-hint">${isVulnerable ? 'Profiliniz (Emekli / Dar Gelirli) sosyal kalkan kapsamına uygundur.' : 'Ödeme güçlüğü riskine karşı talep oluşturabilirsiniz.'}</span>
                <button type="button" id="btn-request-sukna" class="btn btn-primary btn-sm">
                  Hazine Paydaşlığı &amp; Ömür Boyu Sükna Hakkı Talep Et
                </button>
              </div>
            `
        }
      </section>

      <section class="card" aria-labelledby="kalkan-tenant-title">
        <div class="card-header">
          <h3 id="kalkan-tenant-title">Kiracı Koruma Kalkanı (Yargıtay 3. HD — TBK m. 355)</h3>
          <span class="badge ${karotAlert ? 'badge-danger' : 'badge-info'}">
            ${karotAlert ? 'Suistimal Alarmı' : 'Aktif Takip'}
          </span>
        </div>
        ${
          karotAlert
            ? `<div class="alert-banner alert-danger"><strong>Belediye Abonelik Takibi: Şüpheli Karot Suistimali Tespit Edildi</strong> — Tahliye üzerinden ${project.days_stalled} gün geçmesine rağmen bina yıkılmamış veya yeni abonelik açılmıştır. Yargıtay 3. HD ve TBK m. 355 uyarınca 3 yıl yeniden kiralama yasağı ihlali nedeniyle 1 yıllık kira bedeli tazminat davası açabilirsiniz.</div>`
            : `<div class="alert-banner alert-info">Belediye Abonelik Takibi: Şu an binanızda şüpheli karot/abonelik suistimali sinyali bulunmuyor.</div>`
        }
        <ul class="logs-list" style="margin-top:8px;">
          <li><strong>Sözlü Baskıya Karşı Koruma:</strong> Resmi 6306 riskli yapı tebligatı ve yazılı tahliye süresi olmadan yalnızca sözlü beyanla evden çıkmak zorunda değilsiniz.</li>
          <li><strong>Gerçek Taşınma Maliyeti Karşılaştırması:</strong> Bakanlık klasik kiracı desteği <strong>${formatTL(16000)}</strong> (Yarısı Bizden seçilirse <strong>${formatTL(125000)}</strong>) iken, İstanbul ortalama taşınma + depozito + emlak komisyonu maliyeti <strong>~${formatTL(180000)}</strong> düzeyindedir.</li>
          <li><strong>TBK m. 355 Güvencesi:</strong> Dönüşüm gerekçesiyle tahliye edilen yer yıkılmayıp başkasına kiralanırsa 1 yıllık güncel kira tutarından az olmamak üzere tazminat talep edilebilir.</li>
        </ul>
      </section>
    </div>
  `;
}

function renderKomsularTab(selectedOwner, project, projectOwners) {
  const sh = project.shields || {};
  const maxApse = Number(sh.arse_payi_sapma_max || 0);
  const apseAlert = Boolean(sh.apse_alert);

  const rowsHtml = projectOwners
    .map((o) => {
      const isSelf = Number(o.id) === Number(selectedOwner.id);
      const tapuPct = computeTapuPct(o);
      const spkPct = Number(o.spk_value_share_pct ?? tapuPct);
      const diff = o.role === 'malik' ? Number(Math.abs(spkPct - tapuPct).toFixed(1)) : 0;
      const rowApseRisk = o.role === 'malik' && diff > 15;
      const cons = CONSENSUS_META[o.consensus_status] || CONSENSUS_META.gorusuluyor;
      const aid = AID_LABEL[o.rent_aid_status] || { text: o.rent_aid_status, badge: 'badge-neutral' };

      return `
        <tr style="${isSelf ? 'background:#f0f9ff;' : ''}">
          <td>
            <strong>${escapeHtml(o.full_name)}</strong>
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:3px;">
              ${isSelf ? '<span class="badge badge-info">Seçili Profil</span>' : ''}
              ${Number(o.is_retiree) === 1 ? '<span class="badge badge-warn">Emekli</span>' : ''}
              ${Number(o.sukna_requested) === 1 ? '<span class="badge badge-ok">Sükna Talebi</span>' : ''}
            </div>
          </td>
          <td>
            <strong>${escapeHtml(o.unit_label)}</strong>
            <div class="card-hint">${o.role === 'kiraci' ? 'Kiracı' : 'Kat Maliki'} • ${o.old_net_sqm} → ${o.new_net_sqm} m²</div>
          </td>
          <td>
            ${
              o.role === 'malik'
                ? `<strong>${o.share_num}/${o.share_den}</strong> <span class="card-hint">(%${tapuPct.toFixed(1)})</span>`
                : '<span class="card-hint">Kiracı (Pay Yok)</span>'
            }
          </td>
          <td>
            ${
              o.role === 'malik'
                ? `<strong>%${spkPct.toFixed(1)}</strong> ${
                    rowApseRisk
                      ? `<span class="badge badge-danger" title="Yargıtay 5. HD Arsa Payı Düzeltme Riski">Sapma %${diff} (&gt;%15)</span>`
                      : `<span class="card-hint">(Sapma %${diff})</span>`
                  }`
                : '<span class="card-hint">—</span>'
            }
          </td>
          <td><span class="badge ${cons.badge}">${escapeHtml(cons.short)}</span></td>
          <td>
            <span class="badge ${Number(o.evacuated) === 1 ? 'badge-ok' : 'badge-neutral'}">
              ${Number(o.evacuated) === 1 ? 'Tahliye Edildi' : 'Binada'}
            </span>
          </td>
          <td>
            <div>${o.support_choice === 'YARISI_BIZDEN' ? 'Yarısı Bizden' : 'Kira Yardımı'}</div>
            <span class="badge ${aid.badge}">${escapeHtml(aid.text)}</span>
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="section-header">
      <div>
        <h2>Apartman &amp; Paydaşlar Listesi</h2>
        <p class="section-desc">
          ${escapeHtml(project.code)} • ${escapeHtml(project.name)} — Toplam ${projectOwners.length} kayıtlı paydaş (%${project.consensus_pct} uzlaşma)
        </p>
      </div>
      <button type="button" id="btn-malik-add-owner" class="btn btn-primary btn-sm">
        + Hak Sahibi Ekle
      </button>
    </div>

    ${
      apseAlert
        ? `<div class="alert-banner alert-danger" role="alert">
            <strong>Arsa Payı Sapma Endeksi Yüksek (%${maxApse} &gt; %15):</strong> Yargıtay 5. HD içtihatlarına göre tapu arsa payı ile SPK değer payı arasında %15 üzeri sapma bulunan binalarda yıkım öncesi Arsa Payı Düzeltme Davası açılması ve sürecin 2,5–5 yıl kilitlenmesi riski vardır.
          </div>`
        : `<div class="alert-banner alert-ok">Arsa Payı Sapma Endeksi (%${maxApse}): Yasal risk eşiğinin (&le;%15) altında.</div>`
    }

    <section class="card" aria-labelledby="komsular-table-title">
      <div class="card-header">
        <h3 id="komsular-table-title">Bina Malikleri &amp; Kiracılar Tablosu</h3>
        <span class="badge ${project.salt_cogunluk_ok ? 'badge-ok' : 'badge-warn'}">
          %${project.consensus_pct} Uzlaşma (${project.malik_count} Malik / ${project.kiraci_count} Kiracı)
        </span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Hak Sahibi</th>
              <th>Bölüm &amp; Statü</th>
              <th>Tapu Arsa Payı</th>
              <th>SPK Değer Payı</th>
              <th>Uzlaşma Durumu</th>
              <th>Tahliye</th>
              <th>Destek Tercihi</th>
            </tr>
          </thead>
          <tbody>
            ${
              rowsHtml ||
              '<tr><td colspan="7">Bu binada henüz kayıtlı paydaş bulunmuyor.</td></tr>'
            }
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export function renderMalikPortal(containerEl, ctx) {
  const bootstrap = ctx.bootstrap || {};
  const owners = bootstrap.owners || [];
  const projects = bootstrap.projects || [];
  const contractors = bootstrap.contractors || [];
  const stages = bootstrap.stages || [];

  if (owners.length === 0) {
    containerEl.innerHTML = `
      <section class="card">
        <h2>Malik &amp; Kiracı Portalı</h2>
        <p class="section-desc">Henüz kayıtlı vatandaş / hak sahibi profili bulunmuyor.</p>
        <button type="button" id="btn-malik-empty-add" class="btn btn-primary">+ Hak Sahibi Ekle</button>
      </section>
    `;
    const addBtn = containerEl.querySelector('#btn-malik-empty-add');
    if (addBtn) addBtn.addEventListener('click', () => ctx.openModal('modal-owner'));
    return;
  }

  const selectedOwner =
    owners.find((o) => Number(o.id) === Number(ctx.state.selectedOwnerId)) || owners[0];
  ctx.state.selectedOwnerId = selectedOwner.id;

  const project =
    projects.find((p) => Number(p.id) === Number(selectedOwner.project_id)) || projects[0];
  if (!project) {
    containerEl.innerHTML = `<section class="card"><h2>Proje Bulunamadı</h2></section>`;
    return;
  }

  const projectOwners = owners.filter((o) => Number(o.project_id) === Number(project.id));
  const contractor = project.contractor_id
    ? contractors.find((c) => Number(c.id) === Number(project.contractor_id)) || null
    : null;

  const activeTab = ['binam', 'destek', 'kalkan', 'komsular'].includes(ctx.activeTab)
    ? ctx.activeTab
    : 'binam';

  const simEntry = getOwnerSimEntry(selectedOwner, project);
  let tabHtml = '';
  if (activeTab === 'binam') {
    tabHtml = renderBinamTab(selectedOwner, project, stages);
  } else if (activeTab === 'destek') {
    tabHtml = renderDestekTab(selectedOwner, project, simEntry);
  } else if (activeTab === 'kalkan') {
    tabHtml = renderKalkanTab(selectedOwner, project, contractor);
  } else {
    tabHtml = renderKomsularTab(selectedOwner, project, projectOwners);
  }

  containerEl.innerHTML = `
    ${renderPersonaBar(owners, selectedOwner, project)}
    ${tabHtml}
  `;

  // Bind persona switcher
  const personaSelect = containerEl.querySelector('#malik-persona-select');
  if (personaSelect) {
    personaSelect.addEventListener('change', (e) => {
      ctx.state.selectedOwnerId = Number(e.target.value);
      ctx.switchTab(activeTab);
    });
  }

  // Bind consensus buttons (Tab: binam)
  containerEl.querySelectorAll('[data-malik-consensus]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const consensus_status = btn.dataset.malikConsensus;
      try {
        btn.disabled = true;
        const res = await ctx.apiFetch(`/api/owners/${selectedOwner.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ consensus_status }),
        });
        ctx.showToast(
          `Uzlaşma kararınız güncellendi (%${res.projectDetail?.project?.consensus_pct ?? project.consensus_pct}).`
        );
        await syncUpdatedBootstrap(ctx, res);
      } catch (err) {
        btn.disabled = false;
        ctx.showToast(err.message);
      }
    });
  });

  // Bind m. 16/7 support choice buttons (Tab: destek)
  containerEl.querySelectorAll('[data-support-choice]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const support_choice = btn.dataset.supportChoice;
      try {
        btn.disabled = true;
        const res = await ctx.apiFetch(`/api/owners/${selectedOwner.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ support_choice }),
        });
        // Keep simulator synced with the new saved choice
        simEntry.input.program_type = support_choice;
        simEntry.result = null;
        ctx.showToast(
          support_choice === 'YARISI_BIZDEN'
            ? 'Tercihiniz Yarısı Bizden (125.000 TL tahliye + hibe/kredi) olarak kaydedildi.'
            : 'Tercihiniz Klasik Kira Yardımı (m. 16/7) olarak kaydedildi.'
        );
        await syncUpdatedBootstrap(ctx, res);
      } catch (err) {
        btn.disabled = false;
        ctx.showToast(err.message);
      }
    });
  });

  // Bind simulator form & auto-run on 'destek' tab
  const simForm = containerEl.querySelector('#malik-sim-form');
  if (simForm) {
    const runSimulation = async () => {
      const payload = {
        unit_type: containerEl.querySelector('#sim-unit-type').value,
        unit_order: Number(containerEl.querySelector('#sim-unit-order').value || 1),
        occupant_type: containerEl.querySelector('#sim-occupant-type').value,
        program_type: containerEl.querySelector('#sim-program-type').value,
        zone_type: containerEl.querySelector('#sim-zone-type').value,
        income_bracket: containerEl.querySelector('#sim-income-bracket').value,
        is_retiree: containerEl.querySelector('#sim-is-retiree').checked,
        pera_de: containerEl.querySelector('#sim-pera-de').checked,
        estimated_unit_cost_tl: Number(containerEl.querySelector('#sim-unit-cost').value || 0),
        net_sqm: Number(containerEl.querySelector('#sim-net-sqm').value || 85),
        unit_value_tl: Number(containerEl.querySelector('#sim-unit-value').value || 6500000),
        annual_tufe_pct: Number(containerEl.querySelector('#sim-tufe-pct').value || 0),
      };
      simEntry.input = payload;

      const resultsBox = containerEl.querySelector('#malik-sim-results');
      if (!resultsBox) return;
      try {
        const result = await ctx.apiFetch('/api/simulate-finance', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        simEntry.result = result;
        resultsBox.innerHTML = renderSimResultsHtml(result);
      } catch (err) {
        resultsBox.innerHTML = `<div class="alert-banner alert-danger">${escapeHtml(err.message)}</div>`;
        ctx.showToast(err.message);
      }
    };

    simForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await runSimulation();
      ctx.showToast('Kişisel finansman ve 10 yıllık kredi simülasyonu güncellendi.');
    });

    simForm.addEventListener('change', () => {
      runSimulation();
    });

    if (!simEntry.result && !simEntry.loading) {
      simEntry.loading = true;
      runSimulation().finally(() => {
        simEntry.loading = false;
      });
    }
  }

  // Bind Sükna request button (Tab: kalkan)
  const suknaBtn = containerEl.querySelector('#btn-request-sukna');
  if (suknaBtn) {
    suknaBtn.addEventListener('click', async () => {
      try {
        suknaBtn.disabled = true;
        const res = await ctx.apiFetch(`/api/owners/${selectedOwner.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ sukna_requested: true }),
        });
        ctx.showToast('Hazine Paydaşlığı & Ömür Boyu Sükna Hakkı talebiniz kaydedildi.');
        await syncUpdatedBootstrap(ctx, res);
      } catch (err) {
        suknaBtn.disabled = false;
        ctx.showToast(err.message);
      }
    });
  }

  // Bind + Hak Sahibi Ekle button (Tab: komsular)
  const addOwnerBtn = containerEl.querySelector('#btn-malik-add-owner');
  if (addOwnerBtn) {
    addOwnerBtn.addEventListener('click', () => {
      const noProject = document.getElementById('no-project');
      if (noProject && project) {
        noProject.value = String(project.id);
      }
      ctx.openModal('modal-owner');
    });
  }
}
