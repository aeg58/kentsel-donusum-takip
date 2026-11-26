import {
  DISTRICTS,
  RISK_META,
  STAGE_COLOR,
  RESULT_META,
  escapeHtml,
  formatTL,
  stageShort,
} from './shared.js';
import { mountIstanbul3DMap } from './map3d.js';

const MANSARD_META = {
  IPTAL_RISKI: { label: '2026 Çatı Plan İptal Riski', badge: 'badge-danger' },
  KAZANILMIS_HAK: { label: 'Kazanılmış Hak (06.01.2026 Öncesi)', badge: 'badge-ok' },
  YOK: { label: 'Standart Çatı / Mansard Yok', badge: 'badge-neutral' },
};

const CONTRACTOR_RISK_META = {
  kritik: { label: 'Kritik Kapasite Aşımı', badge: 'badge-danger' },
  uyari: { label: 'Teminat / Kapasite Uyarısı', badge: 'badge-warn' },
  uygun: { label: 'Uygun', badge: 'badge-ok' },
};

const CONSENSUS_META = {
  kabul: { label: 'Uzlaştı', badge: 'badge-ok' },
  gorusuluyor: { label: 'Görüşülüyor', badge: 'badge-warn' },
  itiraz: { label: 'İtiraz', badge: 'badge-danger' },
};

const INCOME_LABEL = {
  LOW_2MW: 'Dar Gelirli (≤2 Asgari Ücret)',
  MID_3MW: 'Orta Gelirli (≤3 Asgari Ücret)',
  STANDARD: 'Standart Gelir',
};

function getFilteredProjects(projects, state) {
  const q = String(state.searchQuery || '').trim().toLowerCase();
  const f = state.filters || {};

  return (projects || []).filter((p) => {
    if (f.district && p.district !== f.district) return false;
    if (f.stage && p.stage !== f.stage) return false;
    if (f.risk && p.risk_level !== f.risk) return false;
    if (f.mansard && p.mansard_status !== f.mansard) return false;

    if (q) {
      const haystack = [
        p.code,
        p.name,
        p.district,
        p.mahalle,
        p.ada,
        p.parsel,
        p.address,
        p.contractor,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function downloadOwnersCsv(owners) {
  const headers = [
    'Proje Kodu',
    'Proje Adı',
    'İlçe',
    'Mahalle',
    'Ad Soyad',
    'TC Maskeli',
    'Statü',
    'Bağımsız Bölüm',
    'Arsa Payı',
    'SPK Pay (%)',
    'Emekli',
    'Gelir Grubu',
    'Uzlaşma',
    'Destek Tercihi',
    'Kira Yardımı Durumu',
    'Aylık Yardım (TL)',
  ];

  const rows = (owners || []).map((o) => [
    o.project_code || '',
    o.project_name || '',
    o.project_district || '',
    o.project_mahalle || '',
    o.full_name || '',
    o.tc_masked || '',
    o.role === 'malik' ? 'Kat Maliki' : 'Kiracı',
    o.unit_label || '',
    o.role === 'malik' ? `${o.share_num}/${o.share_den}` : '-',
    o.role === 'malik' ? `${o.spk_value_share_pct ?? 0}` : '-',
    Number(o.is_retiree) === 1 ? 'Evet' : 'Hayır',
    INCOME_LABEL[o.income_bracket] || o.income_bracket || '',
    CONSENSUS_META[o.consensus_status]?.label || o.consensus_status || '',
    o.support_choice || '',
    o.rent_aid_status || '',
    Number(o.monthly_aid_tl || 0),
  ]);

  const escapeCsv = (val) => {
    const s = String(val ?? '');
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(';')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kentdonusum-hak-sahipleri-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadTbk355Notice(project) {
  const text = [
    'T.C. BELEDİYE BAŞKANLIĞI — KENTSEL DÖNÜŞÜM VE ZABITA MÜDÜRLÜĞÜ',
    'TBK M. 355 VE 6306 SAYILI KANUN KAPSAMINDA TAHLİYE SONRASI DENETİM TUTANAĞI',
    '=========================================================================',
    `Tarih: ${new Date().toISOString().slice(0, 10)}`,
    `Dosya Kodu: ${project.code}`,
    `Yapı Adı: ${project.name}`,
    `Konum: ${project.district} / ${project.mahalle} — Ada ${project.ada} / Parsel ${project.parsel}`,
    `Açık Adres: ${project.address}`,
    `Mevcut Aşama: ${project.stage}`,
    `Tahliye Sonrası Bekleme Süresi: ${project.days_stalled || 0} gün`,
    `Tahliye Sonrası Yeni Abonelik Sinyali: ${Number(project.post_evac_hookup_flag) === 1 ? 'TESPİT EDİLDİ' : 'Yok'}`,
    '',
    'BULGU VE HUKUKİ DEĞERLENDİRME:',
    '6306 sayılı Kanun kapsamında riskli yapı/yenileme gerekçesiyle kiracı tahliyesi tamamlanmasına',
    'rağmen yasal yıkım süreci başlatılmamış ve bağımsız bölüm üzerinde yeniden abonelik/kullanım',
    'sinyali gözlemlenmiştir. Türk Borçlar Kanunu m. 355 (yeniden kiralama yasağı ve tazminat)',
    'kapsamında hak sahibi kiracıya bildirim ve İGDAŞ/İSKİ/BEDAŞ abonelik mühürleme denetimi',
    'yapılması amacıyla işbu tutanak düzenlenmiştir.',
  ].join('\n');

  const blob = new Blob(['\uFEFF' + text], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `TBK-355-Tutanak-${project.code}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function renderGenelTab(containerEl, ctx) {
  const { bootstrap } = ctx;
  const summary = bootstrap.summary || {};
  const stageCounts = bootstrap.stageCounts || [];
  const alerts = bootstrap.alerts || [];
  const districtStats = bootstrap.districtStats || [];
  const maxStageCount = Math.max(1, ...stageCounts.map((s) => Number(s.count || 0)));

  const consensusRate =
    summary.total_buildings > 0
      ? Math.round((Number(summary.salt_cogunluk_reached || 0) / Number(summary.total_buildings)) * 100)
      : 0;

  containerEl.innerHTML = `
    <div class="section-header">
      <div>
        <h2>Belediye Kentsel Dönüşüm Yönetici Özeti</h2>
        <p class="section-desc">6306 / 7471 sayılı kanun kapsamında İstanbul ilçe portföyü, uzlaşma hunisi ve koruma alarmları.</p>
      </div>
      <div class="topbar-actions">
        <button type="button" class="btn btn-outline btn-sm" id="bel-goto-3d">3B CBS Haritası</button>
        <button type="button" class="btn btn-primary btn-sm" id="bel-goto-koruma">Sosyal Koruma Masası</button>
      </div>
    </div>

    <div class="kpi-grid">
      <article class="kpi-card">
        <span class="kpi-label">Aktif Dönüşüm Dosyası</span>
        <strong class="kpi-value">${Number(summary.total_buildings || 0)}</strong>
        <span class="kpi-sub">${Number(summary.high_risk_buildings || 0)} yüksek / çok yüksek riskli yapı</span>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Bağımsız Bölüm &amp; Nüfus</span>
        <strong class="kpi-value">${Number(summary.total_units || 0)} / ${Number(summary.total_residents || 0)}</strong>
        <span class="kpi-sub">İskânı tamamlanan: ${Number(summary.completed_projects || 0)} dosya</span>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">%50+1 Salt Çoğunluk</span>
        <strong class="kpi-value">${Number(summary.salt_cogunluk_reached || 0)} / ${Number(summary.total_buildings || 0)}</strong>
        <span class="kpi-sub">Portföyün %${consensusRate}'i kanuni çoğunlukta</span>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">Kritik Koruma Alarmları</span>
        <strong class="kpi-value">${Number(summary.critical_shields_count || 0)}</strong>
        <span class="kpi-sub">Aylık Kira Yardımı: ${escapeHtml(formatTL(summary.total_monthly_aid_tl || 0))}</span>
      </article>
    </div>

    <div class="dashboard-grid">
      <section class="card" aria-labelledby="bel-funnel-title">
        <div class="card-header">
          <h3 id="bel-funnel-title">9 Aşamalı 6306 / 7471 Süreç Hunisi</h3>
          <span class="card-hint">Aşama çubuğuna tıklayarak envanteri filtreleyin</span>
        </div>
        <div class="stage-funnel">
          ${stageCounts
            .map((st) => {
              const cnt = Number(st.count || 0);
              const pct = Math.round((cnt / maxStageCount) * 100);
              const color = STAGE_COLOR[st.id] || '#1d4ed8';
              return `
                <button type="button" class="funnel-row" data-funnel-stage="${escapeHtml(st.id)}" title="${escapeHtml(st.label)} aşamasındaki dosyaları gör">
                  <span>${escapeHtml(st.label)}</span>
                  <span class="funnel-track" aria-hidden="true">
                    <span class="funnel-bar" style="width:${cnt > 0 ? Math.max(8, pct) : 0}%; background:${escapeHtml(color)};"></span>
                  </span>
                  <span class="funnel-count">${cnt}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      </section>

      <section class="card" aria-labelledby="bel-alerts-title">
        <div class="card-header">
          <h3 id="bel-alerts-title">Erken Uyarı &amp; Kanuni Süre Alarmları</h3>
          <span class="badge ${alerts.length > 0 ? 'badge-danger' : 'badge-ok'}">${alerts.length} Kayıt</span>
        </div>
        <div class="alerts-list">
          ${
            alerts.length === 0
              ? '<div class="alert-banner alert-ok">Aktif kritik alarm bulunmuyor.</div>'
              : alerts
                  .map((a) => {
                    const sevBadge = a.severity === 'kritik' ? 'badge-danger' : 'badge-warn';
                    const sevText = a.severity === 'kritik' ? 'Kritik' : 'Uyarı';
                    return `
                      <button type="button" class="alert-item" data-alert-project="${a.project_id}">
                        <div class="alert-item-top">
                          <strong>${escapeHtml(a.code)} — ${escapeHtml(a.name)}</strong>
                          <span class="badge ${sevBadge}">${sevText}</span>
                        </div>
                        <div><strong>${escapeHtml(a.title)}</strong></div>
                        <div class="card-hint">${escapeHtml(a.detail)}</div>
                        <div class="card-hint">${escapeHtml(a.mahalle)}${a.deadline_date ? ` • Son Tarih: ${escapeHtml(a.deadline_date)}` : ''}</div>
                      </button>
                    `;
                  })
                  .join('')
          }
        </div>
      </section>
    </div>

    <section class="card" aria-labelledby="bel-district-title">
      <div class="card-header">
        <h3 id="bel-district-title">İlçe Bazlı Risk, Uzlaşma ve Alarm Dağılımı</h3>
        <span class="card-hint">İstanbul pilot ilçeleri canlı özet</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>İlçe</th>
              <th>Dosya Sayısı</th>
              <th>Bağımsız Bölüm</th>
              <th>Yüksek Riskli Yapı</th>
              <th>Ort. Uzlaşma (%)</th>
              <th>Aktif Alarm</th>
              <th>İşlem</th>
            </tr>
          </thead>
          <tbody>
            ${
              districtStats.length === 0
                ? '<tr><td colspan="7">İlçe verisi bulunamadı.</td></tr>'
                : districtStats
                    .map(
                      (d) => `
                        <tr>
                          <td><strong>${escapeHtml(d.district)}</strong></td>
                          <td>${Number(d.project_count || 0)}</td>
                          <td>${Number(d.unit_count || 0)}</td>
                          <td>
                            <span class="badge ${d.high_risk_count > 0 ? 'badge-warn' : 'badge-ok'}">
                              ${Number(d.high_risk_count || 0)} Yapı
                            </span>
                          </td>
                          <td>%${Number(d.avg_consensus_pct || 0)}</td>
                          <td>
                            <span class="badge ${d.alert_count > 0 ? 'badge-danger' : 'badge-ok'}">
                              ${Number(d.alert_count || 0)} Alarm
                            </span>
                          </td>
                          <td>
                            <button type="button" class="btn btn-outline btn-sm" data-filter-district="${escapeHtml(d.district)}">
                              Envanterde Gör
                            </button>
                          </td>
                        </tr>
                      `
                    )
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </section>
  `;

  containerEl.querySelector('#bel-goto-3d')?.addEventListener('click', () => ctx.switchTab('harita3b'));
  containerEl.querySelector('#bel-goto-koruma')?.addEventListener('click', () => ctx.switchTab('koruma'));

  containerEl.querySelectorAll('[data-funnel-stage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.state.filters.stage = btn.dataset.funnelStage;
      ctx.switchTab('envanter');
    });
  });

  containerEl.querySelectorAll('[data-alert-project]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.openProjectDrawer(Number(btn.dataset.alertProject));
    });
  });

  containerEl.querySelectorAll('[data-filter-district]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.state.filters.district = btn.dataset.filterDistrict;
      ctx.switchTab('envanter');
    });
  });
}

function renderHarita3BTab(containerEl, ctx) {
  const { bootstrap, state } = ctx;
  const allProjects = bootstrap.projects || [];
  const filteredProjects = getFilteredProjects(allProjects, state);
  const mapProjects = filteredProjects.length > 0 ? filteredProjects : allProjects;

  const selectedProject =
    mapProjects.find((p) => Number(p.id) === Number(state.selectedMapProjectId)) ||
    mapProjects[0] ||
    null;

  if (selectedProject) {
    state.selectedMapProjectId = selectedProject.id;
  }

  containerEl.innerHTML = `
    <div class="section-header">
      <div>
        <h2>3B İstanbul CBS Haritası &amp; Mansard Kütle İnceleme</h2>
        <p class="section-desc">3B yapı kütleleri üzerinde PERA risk sınıfı, Mansard 2026 yargı durumu ve parsel koruma göstergelerini inceleyin.</p>
      </div>
      <span class="meta-pill">${mapProjects.length} Parsel Görünür</span>
    </div>

    <div class="map-layout">
      <div class="card">
        <div class="card-header">
          <h3>İstanbul 3B Kütle &amp; Zemin Görünümü</h3>
          <span class="card-hint">Bir parsele tıklayarak sağdaki teknik künyeyi güncelleyin</span>
        </div>
        <div id="belediye-map3d-mount"></div>
      </div>

      <aside id="belediye-map-sidebar" class="card" aria-label="Seçili Parsel Teknik Künyesi"></aside>
    </div>
  `;

  const sidebarEl = containerEl.querySelector('#belediye-map-sidebar');
  const mapMountEl = containerEl.querySelector('#belediye-map3d-mount');

  function updateSidebar(p) {
    if (!sidebarEl) return;
    if (!p) {
      sidebarEl.innerHTML = `
        <div class="card-header">
          <h3>Seçili Parsel Künyesi</h3>
        </div>
        <p class="card-hint">Harita üzerinden bir parsel seçiniz.</p>
      `;
      return;
    }

    const risk = RISK_META[p.risk_level] || { label: p.risk_level, badge: 'badge-neutral' };
    const mansard = MANSARD_META[p.mansard_status] || {
      label: p.mansard_status || 'Belirsiz',
      badge: 'badge-neutral',
    };
    const sh = p.shields || {};
    const cRisk = CONTRACTOR_RISK_META[p.contractor_risk_status] || CONTRACTOR_RISK_META.uygun;
    const stageTxt = stageShort(bootstrap.stages, p.stage);

    sidebarEl.innerHTML = `
      <div class="card-header">
        <h3>Seçili Parsel Künyesi</h3>
        <span class="meta-pill">${escapeHtml(p.code)}</span>
      </div>

      <div style="margin-bottom: 10px;">
        <strong style="font-size: 1.04rem; color: var(--role-header);">${escapeHtml(p.name)}</strong>
        <div class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • Ada ${escapeHtml(p.ada)} / Parsel ${escapeHtml(p.parsel)}</div>
        <div class="card-hint">${escapeHtml(p.address)}</div>
      </div>

      <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px;">
        <span class="badge ${risk.badge}">${escapeHtml(risk.label)}</span>
        <span class="badge badge-info">PERA Sınıfı: ${escapeHtml(p.pera_grade || '-')} (${Number(p.risk_score || 0)})</span>
        <span class="badge badge-neutral">Aşama: ${escapeHtml(stageTxt)}</span>
      </div>

      <div style="margin-bottom: 12px;">
        <div class="kpi-label" style="margin-bottom: 4px;">Mansard / Çatı Plan Notu (2026 Yargı)</div>
        <span class="badge ${mansard.badge}">${escapeHtml(mansard.label)}</span>
        ${sh.mansard_alert ? `<p class="card-hint" style="margin: 6px 0 0; color: var(--danger-text);">${escapeHtml(sh.mansard_alert)}</p>` : ''}
      </div>

      <div class="tech-grid" style="grid-template-columns: repeat(2, 1fr); margin-bottom: 12px;">
        <div class="tech-item">
          <span>Net Alan Kaybı</span>
          <strong>-%${Number(sh.net_area_loss_pct || 0)} (${Number(p.old_avg_net_sqm || 0)} → ${Number(p.new_avg_net_sqm || 0)} m²)</strong>
        </div>
        <div class="tech-item">
          <span>Arsa Payı Sapma Endeksi</span>
          <strong style="${sh.apse_alert ? 'color: var(--danger-text);' : ''}">%${Number(sh.arse_payi_sapma_max || 0)} ${sh.apse_alert ? '(> %15 Risk)' : '(Normal)'}</strong>
        </div>
        <div class="tech-item">
          <span>%50+1 Uzlaşma</span>
          <strong>%${Number(p.consensus_pct || 0)} (${p.salt_cogunluk_ok ? 'Sağlandı' : 'Bekleniyor'})</strong>
        </div>
        <div class="tech-item">
          <span>Kat / Zemin</span>
          <strong>${Number(p.old_floors || 0)} → ${Number(p.new_floors || 0)} Kat • ${escapeHtml(p.soil_class)}</strong>
        </div>
      </div>

      <div class="card" style="background: var(--surface-alt); padding: 10px; margin-bottom: 12px;">
        <div class="kpi-label">Yüklenici &amp; YAMBİS Yetki Belgesi</div>
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 4px;">
          <strong>${escapeHtml(p.contractor || 'Henüz atanmadı')}</strong>
          <span class="badge ${cRisk.badge}">
            ${p.contractor_yambis_group ? `YAMBİS ${escapeHtml(p.contractor_yambis_group)} Grubu` : 'Grup Yok'}
          </span>
        </div>
      </div>

      <button type="button" class="btn btn-primary" style="width: 100%;" data-open-project="${p.id}">
        Tam Dosyayı Aç &amp; Yönet
      </button>
    `;
  }

  updateSidebar(selectedProject);

  mountIstanbul3DMap(mapMountEl, {
    projects: mapProjects,
    selectedProjectId: selectedProject ? selectedProject.id : null,
    onSelectProject: (projOrId) => {
      const targetId =
        typeof projOrId === 'object' && projOrId !== null ? projOrId.id : Number(projOrId);
      const found =
        mapProjects.find((item) => Number(item.id) === Number(targetId)) ||
        allProjects.find((item) => Number(item.id) === Number(targetId)) ||
        null;
      if (found) {
        state.selectedMapProjectId = found.id;
        updateSidebar(found);
      }
    },
  });
}

function renderEnvanterTab(containerEl, ctx) {
  const { bootstrap, state } = ctx;
  const projects = bootstrap.projects || [];
  const stages = bootstrap.stages || [];
  const filters = state.filters || {};
  const filtered = getFilteredProjects(projects, state);
  const mode = state.inventoryMode === 'kanban' ? 'kanban' : 'table';

  containerEl.innerHTML = `
    <div class="section-header">
      <div>
        <h2>Proje Envanteri — Tablo &amp; Aşama Panosu</h2>
        <p class="section-desc">Toplam ${projects.length} dosya içinden ${filtered.length} sonuç listeleniyor.</p>
      </div>
      <div class="topbar-actions">
        <div role="group" aria-label="Envanter Görünüm Modu" style="display: inline-flex; gap: 4px;">
          <button type="button" class="btn btn-sm ${mode === 'table' ? 'btn-primary' : 'btn-outline'}" data-inv-mode="table" aria-pressed="${mode === 'table'}">
            Tablo
          </button>
          <button type="button" class="btn btn-sm ${mode === 'kanban' ? 'btn-primary' : 'btn-outline'}" data-inv-mode="kanban" aria-pressed="${mode === 'kanban'}">
            Aşama Panosu (Kanban)
          </button>
        </div>
        <button type="button" class="btn btn-accent btn-sm" id="bel-btn-new-project">+ Yeni Dosya</button>
      </div>
    </div>

    <section class="card" aria-labelledby="bel-filter-title">
      <h3 id="bel-filter-title" class="sr-only">Envanter Filtreleri</h3>
      <div class="filter-bar">
        <div class="filter-item">
          <label for="bel-f-district">İlçe</label>
          <select id="bel-f-district" class="form-select">
            <option value="">Tüm İlçeler</option>
            ${DISTRICTS.map(
              (d) => `<option value="${escapeHtml(d)}" ${filters.district === d ? 'selected' : ''}>${escapeHtml(d)}</option>`
            ).join('')}
          </select>
        </div>

        <div class="filter-item">
          <label for="bel-f-stage">Süreç Aşaması</label>
          <select id="bel-f-stage" class="form-select">
            <option value="">Tüm Aşamalar</option>
            ${stages
              .map(
                (st) => `<option value="${escapeHtml(st.id)}" ${filters.stage === st.id ? 'selected' : ''}>${escapeHtml(st.label)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="filter-item">
          <label for="bel-f-risk">Risk Seviyesi</label>
          <select id="bel-f-risk" class="form-select">
            <option value="">Tüm Risk Seviyeleri</option>
            ${Object.entries(RISK_META)
              .map(
                ([key, meta]) => `<option value="${escapeHtml(key)}" ${filters.risk === key ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="filter-item">
          <label for="bel-f-mansard">Mansard / Plan Notu</label>
          <select id="bel-f-mansard" class="form-select">
            <option value="">Tümü</option>
            ${Object.entries(MANSARD_META)
              .map(
                ([key, meta]) => `<option value="${escapeHtml(key)}" ${filters.mansard === key ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`
              )
              .join('')}
          </select>
        </div>

        <div>
          <button type="button" class="btn btn-outline btn-sm" id="bel-f-reset">Filtreleri Sıfırla</button>
        </div>
      </div>
    </section>

    <section class="card" aria-labelledby="bel-inv-list-title">
      <div class="card-header">
        <h3 id="bel-inv-list-title">${mode === 'kanban' ? '9 Aşamalı Süreç Panosu' : 'Kentsel Dönüşüm Dosyaları'}</h3>
        <span class="meta-pill">${filtered.length} Dosya</span>
      </div>
      ${
        filtered.length === 0
          ? '<div class="alert-banner alert-info">Seçili filtrelere veya arama sorgusuna uygun proje dosyası bulunamadı.</div>'
          : mode === 'table'
            ? `
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Kod</th>
                      <th>Yapı &amp; Ada / Parsel</th>
                      <th>Risk &amp; PERA</th>
                      <th>Süreç Aşaması</th>
                      <th>%50+1 Uzlaşma</th>
                      <th>Mansard / Koruma</th>
                      <th>Yüklenici</th>
                      <th>İşlem</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filtered
                      .map((p) => {
                        const risk = RISK_META[p.risk_level] || { label: p.risk_level, badge: 'badge-neutral' };
                        const mansard = MANSARD_META[p.mansard_status] || MANSARD_META.YOK;
                        const sh = p.shields || {};
                        const stageTxt = stageShort(stages, p.stage);
                        const flagBadges = [];
                        if (p.mansard_status === 'IPTAL_RISKI') {
                          flagBadges.push(`<span class="badge ${mansard.badge}">Mansard İptal</span>`);
                        } else if (p.mansard_status === 'KAZANILMIS_HAK') {
                          flagBadges.push(`<span class="badge ${mansard.badge}">Kazanılmış Hak</span>`);
                        }
                        if (sh.apse_alert) flagBadges.push('<span class="badge badge-warn">APSE &gt;%15</span>');
                        if (sh.karot_abuse_alert) flagBadges.push('<span class="badge badge-danger">Karot Suistimali</span>');
                        if (sh.retiree_social_shield) flagBadges.push('<span class="badge badge-info">Sosyal Kalkan</span>');
                        if (flagBadges.length === 0) flagBadges.push('<span class="badge badge-neutral">Standart</span>');

                        return `
                          <tr>
                            <td><strong>${escapeHtml(p.code)}</strong></td>
                            <td>
                              <strong>${escapeHtml(p.name)}</strong>
                              <div class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • Ada ${escapeHtml(p.ada)}/${escapeHtml(p.parsel)}</div>
                            </td>
                            <td>
                              <span class="badge ${risk.badge}">${escapeHtml(risk.label)}</span>
                              <div class="card-hint">PERA ${escapeHtml(p.pera_grade)} • ${Number(p.unit_count || 0)} BB</div>
                            </td>
                            <td><span class="badge badge-info">${escapeHtml(stageTxt)}</span></td>
                            <td>
                              <span class="badge ${p.salt_cogunluk_ok ? 'badge-ok' : 'badge-warn'}">%${Number(p.consensus_pct || 0)}</span>
                            </td>
                            <td><div style="display:flex;flex-wrap:wrap;gap:4px;">${flagBadges.join('')}</div></td>
                            <td>
                              <span>${escapeHtml(p.contractor || 'Atanmadı')}</span>
                              ${p.contractor_yambis_group ? `<div class="card-hint">Grup ${escapeHtml(p.contractor_yambis_group)}</div>` : ''}
                            </td>
                            <td>
                              <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">Dosyayı Aç</button>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
            : `
              <div class="kanban-board">
                ${stages
                  .map((st) => {
                    const colItems = filtered.filter((p) => p.stage === st.id);
                    const color = STAGE_COLOR[st.id] || '#1d4ed8';
                    return `
                      <div class="kanban-col">
                        <div class="kanban-col-header" style="border-bottom: 3px solid ${escapeHtml(color)}; padding-bottom: 6px;">
                          <span>${escapeHtml(st.short || st.label)}</span>
                          <span class="meta-pill">${colItems.length}</span>
                        </div>
                        ${
                          colItems.length === 0
                            ? '<p class="card-hint">Bu aşamada dosya yok.</p>'
                            : colItems
                                .map((p) => {
                                  const risk = RISK_META[p.risk_level] || { label: p.risk_level, badge: 'badge-neutral' };
                                  return `
                                    <button type="button" class="kanban-card" data-open-project="${p.id}">
                                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%;">
                                        <span class="card-hint">${escapeHtml(p.code)}</span>
                                        <span class="badge ${risk.badge}">${escapeHtml(p.pera_grade || '-')}</span>
                                      </div>
                                      <strong>${escapeHtml(p.name)}</strong>
                                      <span class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)}</span>
                                      <span class="card-hint">Uzlaşma: %${Number(p.consensus_pct || 0)} • ${Number(p.unit_count || 0)} BB</span>
                                    </button>
                                  `;
                                })
                                .join('')
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
      }
    </section>
  `;

  containerEl.querySelector('#bel-btn-new-project')?.addEventListener('click', () => {
    ctx.openModal('modal-project');
  });

  containerEl.querySelectorAll('[data-inv-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.state.inventoryMode = btn.dataset.invMode;
      renderEnvanterTab(containerEl, ctx);
    });
  });

  const bindFilter = (id, key) => {
    containerEl.querySelector(id)?.addEventListener('change', (e) => {
      ctx.state.filters[key] = e.target.value;
      renderEnvanterTab(containerEl, ctx);
    });
  };
  bindFilter('#bel-f-district', 'district');
  bindFilter('#bel-f-stage', 'stage');
  bindFilter('#bel-f-risk', 'risk');
  bindFilter('#bel-f-mansard', 'mansard');

  containerEl.querySelector('#bel-f-reset')?.addEventListener('click', () => {
    ctx.state.filters = { district: '', stage: '', risk: '', mansard: '' };
    renderEnvanterTab(containerEl, ctx);
  });
}

function renderYuklenicilerTab(containerEl, ctx) {
  const { bootstrap } = ctx;
  const contractors = bootstrap.contractors || [];
  const projects = bootstrap.projects || [];
  const inspections = bootstrap.inspections || [];

  const bottleneckSites = projects.filter(
    (p) =>
      Number(p.days_stalled || 0) >= 60 ||
      Number(p.trafo_request_sqm || 0) > 0 ||
      Number(p.aykome_ban || 0) === 1
  );

  containerEl.innerHTML = `
    <div class="section-header">
      <div>
        <h2>YAMBİS Müteahhit Sicili &amp; Şantiye Darboğazları</h2>
        <p class="section-desc">YAMBİS yetki grubu m² limitleri, teminat gerçekçiliği, durmuş şantiyeler ve saha tutanakları.</p>
      </div>
      <button type="button" class="btn btn-primary btn-sm" id="bel-btn-new-insp">+ Yeni Saha Tutanağı</button>
    </div>

    <section class="card" aria-labelledby="bel-yambis-title">
      <div class="card-header">
        <h3 id="bel-yambis-title">YAMBİS Müteahhit Kapasite &amp; Teminat Karnesi</h3>
        <span class="meta-pill">${contractors.length} Yüklenici</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Yüklenici Firma</th>
              <th>YAMBİS Grubu</th>
              <th>Tek İş Limiti / Aktif Yük</th>
              <th>Kapasite Aşım Skoru</th>
              <th>Teminat &amp; Gerçek Karşılama</th>
              <th>Tamamlanan / Ort. Gecikme</th>
              <th>Risk Gerekçeleri</th>
            </tr>
          </thead>
          <tbody>
            ${
              contractors.length === 0
                ? '<tr><td colspan="7">Kayıtlı yüklenici bulunamadı.</td></tr>'
                : contractors
                    .map((c) => {
                      const risk = CONTRACTOR_RISK_META[c.risk_status] || CONTRACTOR_RISK_META.uygun;
                      const limitStr = c.limit_sqm
                        ? `${Number(c.limit_sqm).toLocaleString('tr-TR')} m²`
                        : 'Sınırsız';
                      const activeStr = `${Number(c.active_total_sqm || 0).toLocaleString('tr-TR')} m²`;
                      const reasons = c.risk_reasons || [];
                      return `
                        <tr>
                          <td>
                            <strong>${escapeHtml(c.name)}</strong>
                            <div class="card-hint">VKN: ${escapeHtml(c.vkn)} • ${escapeHtml(c.phone || '-')}</div>
                          </td>
                          <td>
                            <span class="badge ${c.yambis_group === 'H' ? 'badge-danger' : 'badge-info'}">
                              Grup ${escapeHtml(c.yambis_group)}
                            </span>
                          </td>
                          <td>
                            <div>Limit: <strong>${limitStr}</strong></div>
                            <div class="card-hint">Aktif: ${activeStr} (${Number(c.active_project_count || 0)} ilçe şantiyesi)</div>
                          </td>
                          <td>
                            <span class="badge ${risk.badge}">
                              ${Number(c.kapasite_asim_skoru || 0)}x — ${escapeHtml(risk.label)}
                            </span>
                          </td>
                          <td>
                            <div>${escapeHtml(c.guarantee_type)}</div>
                            <div class="card-hint">Gerçek Karşılama: <strong>%${Number(c.real_coverage_pct || 0)}</strong> (${Number(c.has_bts) === 1 ? 'BTS Var' : 'BTS Yok'})</div>
                          </td>
                          <td>
                            <div>${Number(c.completed_projects || 0)} Proje</div>
                            <div class="card-hint">Ort. Gecikme: ${Number(c.avg_delay_months || 0)} ay</div>
                          </td>
                          <td>
                            ${
                              reasons.length === 0
                                ? '<span class="badge badge-ok">Temiz Sicil</span>'
                                : `<ul class="logs-list">${reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`
                            }
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </section>

    <div class="grid-2">
      <section class="card" aria-labelledby="bel-bottlenecks-title">
        <div class="card-header">
          <h3 id="bel-bottlenecks-title">Şantiye Darboğazları (Durma / Trafo / AYKOME)</h3>
          <span class="badge ${bottleneckSites.length > 0 ? 'badge-warn' : 'badge-ok'}">${bottleneckSites.length} Dosya</span>
        </div>
        ${
          bottleneckSites.length === 0
            ? '<div class="alert-banner alert-ok">60+ gün durma, trafo veya AYKOME kazı yasağı darboğazı yok.</div>'
            : `
              <div class="alerts-list">
                ${bottleneckSites
                  .map((p) => {
                    const stalled = Number(p.days_stalled || 0);
                    const trafo = Number(p.trafo_request_sqm || 0);
                    const aykome = Number(p.aykome_ban || 0) === 1;
                    return `
                      <div class="drawer-owner-row">
                        <div>
                          <strong>${escapeHtml(p.code)} — ${escapeHtml(p.name)}</strong>
                          <div class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • ${escapeHtml(p.contractor || 'Yüklenici yok')}</div>
                          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;">
                            ${stalled >= 60 ? `<span class="badge ${stalled >= 120 ? 'badge-danger' : 'badge-warn'}">${stalled} Gün Durma</span>` : ''}
                            ${trafo > 0 ? `<span class="badge badge-warn">Trafo Talebi: ${trafo} m²</span>` : ''}
                            ${aykome ? '<span class="badge badge-danger">AYKOME Kazı Yasağı</span>' : ''}
                          </div>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">İncele</button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
        }
      </section>

      <section class="card" aria-labelledby="bel-inspections-title">
        <div class="card-header">
          <h3 id="bel-inspections-title">Saha Denetim &amp; Zabıta Tutanakları</h3>
          <button type="button" class="btn btn-outline btn-sm" id="bel-btn-new-insp-inline">+ Yeni Saha Tutanağı</button>
        </div>
        ${
          inspections.length === 0
            ? '<p class="card-hint">Henüz saha denetim tutanağı kaydı bulunmuyor.</p>'
            : `
              <div class="alerts-list">
                ${inspections
                  .map((ins) => {
                    const resMeta = RESULT_META[ins.result_status] || { text: ins.result_status, badge: 'badge-neutral' };
                    return `
                      <div class="drawer-owner-row" style="align-items:flex-start;">
                        <div style="flex:1;">
                          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                            <strong>${escapeHtml(ins.project_code)} — ${escapeHtml(ins.inspection_type)}</strong>
                            <span class="badge ${resMeta.badge}">${escapeHtml(resMeta.text)}</span>
                          </div>
                          <div class="card-hint">${escapeHtml(ins.project_name)} (${escapeHtml(ins.project_district)}) • ${escapeHtml(ins.inspected_at)} • ${escapeHtml(ins.inspector)}</div>
                          <div style="font-size:0.84rem;margin-top:4px;">${escapeHtml(ins.summary)}</div>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" data-open-project="${ins.project_id}">Dosya</button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
        }
      </section>
    </div>
  `;

  containerEl.querySelector('#bel-btn-new-insp')?.addEventListener('click', () => {
    ctx.openModal('modal-inspection');
  });
  containerEl.querySelector('#bel-btn-new-insp-inline')?.addEventListener('click', () => {
    ctx.openModal('modal-inspection');
  });
}

function renderKorumaTab(containerEl, ctx) {
  const { bootstrap } = ctx;
  const projects = bootstrap.projects || [];
  const owners = bootstrap.owners || [];

  const apseProjects = projects.filter((p) => p.shields?.apse_alert);
  const retireeProjects = projects.filter((p) => p.shields?.retiree_social_shield);
  const contractProjects = projects.filter((p) => (p.shields?.contract_warnings || []).length > 0);
  const karotProjects = projects.filter((p) => p.shields?.karot_abuse_alert);

  containerEl.innerHTML = `
    <div class="section-header">
      <div>
        <h2>Sosyal Masa, Emekli &amp; Kiracı Koruma Kalkanı</h2>
        <p class="section-desc">6306 / 7471 uygulamasında arsa payı sapmaları, emekli sükna koruması, sözleşme tuzakları ve TBK m. 355 kiracı denetimi.</p>
      </div>
      <div class="topbar-actions">
        <button type="button" class="btn btn-outline btn-sm" id="bel-btn-csv-owners">CSV İndir</button>
        <button type="button" class="btn btn-primary btn-sm" id="bel-btn-add-owner">+ Hak Sahibi Ekle</button>
      </div>
    </div>

    <div class="grid-2">
      <section class="card" aria-labelledby="bel-shield-apse">
        <div class="card-header">
          <h3 id="bel-shield-apse">Arsa Payı Sapma Endeksi (&gt;%15)</h3>
          <span class="badge ${apseProjects.length > 0 ? 'badge-warn' : 'badge-ok'}">${apseProjects.length} Dosya</span>
        </div>
        <p class="card-hint">Tapu arsa payı ile SPK rayiç değer payı arasında %15'ten fazla sapma bulunan dosyalar (Yargıtay 5. HD yıkım öncesi düzeltme davası riski).</p>
        ${
          apseProjects.length === 0
            ? '<div class="alert-banner alert-ok">APSE &gt;%15 eşiği aşan dosya bulunmuyor.</div>'
            : `
              <div class="alerts-list">
                ${apseProjects
                  .map(
                    (p) => `
                      <div class="drawer-owner-row">
                        <div>
                          <strong>${escapeHtml(p.code)} — ${escapeHtml(p.name)}</strong>
                          <div class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • Maks. Sapma: <strong>%${Number(p.shields.arse_payi_sapma_max || 0)}</strong></div>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">İncele</button>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            `
        }
      </section>

      <section class="card" aria-labelledby="bel-shield-retiree">
        <div class="card-header">
          <h3 id="bel-shield-retiree">Emekli / Dar Gelirli Sosyal Kalkan</h3>
          <span class="badge ${retireeProjects.length > 0 ? 'badge-info' : 'badge-ok'}">${retireeProjects.length} Dosya</span>
        </div>
        <p class="card-hint">%50+1 çoğunluk sağlanmış ancak ödeme gücü sınırlı emekli/dar gelirli malik içeren dosyalarda SPK rayiç denetimi ve Hazine Sükna (ömür boyu oturma) koruması.</p>
        ${
          retireeProjects.length === 0
            ? '<div class="alert-banner alert-ok">Sosyal kalkan tetikleyen açık artırma riskli dosya yok.</div>'
            : `
              <div class="alerts-list">
                ${retireeProjects
                  .map(
                    (p) => `
                      <div class="drawer-owner-row">
                        <div>
                          <strong>${escapeHtml(p.code)} — ${escapeHtml(p.name)}</strong>
                          <div class="card-hint">${escapeHtml(p.district)} • ${Number(p.shields.vulnerable_dissenter_count || 0)} hassas malik • Uzlaşma: %${Number(p.consensus_pct || 0)}</div>
                          <div class="card-hint">Öneri: SPK Rayiç Denetimi &amp; Hazine Sükna Hakkı Devri</div>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">Sosyal Dosya</button>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            `
        }
      </section>

      <section class="card" aria-labelledby="bel-shield-contract">
        <div class="card-header">
          <h3 id="bel-shield-contract">Peşin Tapu Devri / Sınırsız Vekaletname Tuzakları</h3>
          <span class="badge ${contractProjects.length > 0 ? 'badge-danger' : 'badge-ok'}">${contractProjects.length} Dosya</span>
        </div>
        <p class="card-hint">TMK m. 1023 kapsamında temel atılmadan peşin arsa tapusu devri veya satış/ipotek yetkili geniş vekaletname tespit edilen dosyalar.</p>
        ${
          contractProjects.length === 0
            ? '<div class="alert-banner alert-ok">Sözleşme veya vekaletname tuzağı tespit edilmedi.</div>'
            : `
              <div class="alerts-list">
                ${contractProjects
                  .map(
                    (p) => `
                      <div class="drawer-owner-row" style="align-items:flex-start;">
                        <div style="flex:1;">
                          <strong>${escapeHtml(p.code)} — ${escapeHtml(p.name)}</strong>
                          <div class="card-hint">${escapeHtml(p.contractor || 'Yüklenici')}</div>
                          <ul class="logs-list" style="margin-top:4px; color: var(--danger-text);">
                            ${(p.shields.contract_warnings || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('')}
                          </ul>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">Uyarıyı Gör</button>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            `
        }
      </section>

      <section class="card" aria-labelledby="bel-shield-karot">
        <div class="card-header">
          <h3 id="bel-shield-karot">Kiracı &quot;Karot Suistimali&quot; Avcısı (TBK m. 355)</h3>
          <span class="badge ${karotProjects.length > 0 ? 'badge-danger' : 'badge-ok'}">${karotProjects.length} Alarm</span>
        </div>
        <p class="card-hint">Tahliye sonrası yıkılmayan binada yeni abonelik sinyali veya 180+ gün gecikme durumları için TBK m. 355 tazminat/ceza tutanağı üretir.</p>
        ${
          karotProjects.length === 0
            ? '<div class="alert-banner alert-ok">Tahliye sonrası suistimal şüphesi taşıyan bina bulunmuyor.</div>'
            : `
              <div class="alerts-list">
                ${karotProjects
                  .map(
                    (p) => `
                      <div class="drawer-owner-row" style="align-items:flex-start;">
                        <div style="flex:1;">
                          <strong>${escapeHtml(p.code)} — ${escapeHtml(p.name)}</strong>
                          <div class="card-hint">${escapeHtml(p.district)} / ${escapeHtml(p.mahalle)} • Bekleme: ${Number(p.days_stalled || 0)} gün</div>
                          <div class="card-hint" style="color: var(--danger-text);">
                            ${Number(p.post_evac_hookup_flag) === 1 ? 'Tahliye sonrası yeni abonelik uyarısı tespit edildi.' : 'Tahliye tamamlandı ancak yıkım başlatılmadı.'}
                          </div>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <button type="button" class="btn btn-outline btn-sm" data-tbk-export="${p.id}">TBK m. 355 Tutanak</button>
                          <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">Dosya</button>
                        </div>
                      </div>
                    `
                  )
                  .join('')}
              </div>
            `
        }
      </section>
    </div>

    <section class="card" aria-labelledby="bel-owners-table-title">
      <div class="card-header">
        <h3 id="bel-owners-table-title">Hak Sahipleri &amp; Kiracılar Sicili (KVKK Maskeli)</h3>
        <span class="meta-pill">${owners.length} Kayıt</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Ad Soyad &amp; TC</th>
              <th>Proje / Bölüm</th>
              <th>Statü &amp; Arsa Payı</th>
              <th>Sosyal Profil</th>
              <th>Destek &amp; Kira Yardımı</th>
              <th>Uzlaşma</th>
              <th>İşlem</th>
            </tr>
          </thead>
          <tbody>
            ${
              owners.length === 0
                ? '<tr><td colspan="7">Kayıtlı hak sahibi bulunmuyor.</td></tr>'
                : owners
                    .map((o) => {
                      const cons = CONSENSUS_META[o.consensus_status] || { label: o.consensus_status, badge: 'badge-neutral' };
                      return `
                        <tr>
                          <td>
                            <strong>${escapeHtml(o.full_name)}</strong>
                            <div class="card-hint">${escapeHtml(o.tc_masked)} • ${escapeHtml(o.phone || '-')}</div>
                          </td>
                          <td>
                            <strong>${escapeHtml(o.project_code)}</strong>
                            <div class="card-hint">${escapeHtml(o.unit_label)} (${escapeHtml(o.project_district)})</div>
                          </td>
                          <td>
                            <span>${o.role === 'malik' ? 'Kat Maliki' : 'Kiracı'}</span>
                            <div class="card-hint">${o.role === 'malik' ? `${o.share_num}/${o.share_den} (SPK %${o.spk_value_share_pct})` : 'Sınırlı / Kiracı'}</div>
                          </td>
                          <td>
                            ${Number(o.is_retiree) === 1 ? '<span class="badge badge-info">Emekli</span> ' : ''}
                            <span class="card-hint">${escapeHtml(INCOME_LABEL[o.income_bracket] || o.income_bracket)}</span>
                          </td>
                          <td>
                            <div>${escapeHtml(o.support_choice)}</div>
                            <div class="card-hint">${escapeHtml(o.rent_aid_status)} • ${escapeHtml(formatTL(o.monthly_aid_tl || 0))}/ay</div>
                          </td>
                          <td><span class="badge ${cons.badge}">${escapeHtml(cons.label)}</span></td>
                          <td>
                            <button type="button" class="btn btn-outline btn-sm" data-open-project="${o.project_id}">Dosya</button>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </section>
  `;

  containerEl.querySelector('#bel-btn-csv-owners')?.addEventListener('click', () => {
    downloadOwnersCsv(owners);
    ctx.showToast(`${owners.length} hak sahibi/kiracı kaydı CSV olarak indirildi.`);
  });

  containerEl.querySelector('#bel-btn-add-owner')?.addEventListener('click', () => {
    ctx.openModal('modal-owner');
  });

  containerEl.querySelectorAll('[data-tbk-export]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const proj = projects.find((p) => Number(p.id) === Number(btn.dataset.tbkExport));
      if (proj) {
        downloadTbk355Notice(proj);
        ctx.showToast(`${proj.code} için TBK m. 355 tutanak çıktısı indirildi.`);
      }
    });
  });
}

export function renderBelediyePortal(containerEl, ctx) {
  if (!containerEl || !ctx || !ctx.bootstrap) return;

  switch (ctx.activeTab) {
    case 'harita3b':
      renderHarita3BTab(containerEl, ctx);
      break;
    case 'envanter':
      renderEnvanterTab(containerEl, ctx);
      break;
    case 'yukleniciler':
      renderYuklenicilerTab(containerEl, ctx);
      break;
    case 'koruma':
      renderKorumaTab(containerEl, ctx);
      break;
    case 'genel':
    default:
      renderGenelTab(containerEl, ctx);
      break;
  }
}
