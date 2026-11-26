const state = {
  bootstrap: null,
  activeView: 'dashboard',
  inventoryMode: 'table',
  selectedMapProjectId: null,
  activeDrawerProjectId: null,
  mapColorMode: 'stage',
  showHazardLayer: true,
  mapZoom: 1,
  searchQuery: '',
  filters: {
    mahalle: '',
    stage: '',
    risk: '',
    consensus: '',
  },
  ownerFilters: {
    projectId: '',
    consensus: '',
    aid: '',
  },
  inspectionFilters: {
    projectId: '',
    result: '',
  },
};

const MAHALLE_LIST = [
  'Cumhuriyet Mah.',
  'Merkez Mah.',
  'Atatürk Mah.',
  'Yenişehir Mah.',
  'Fatih Mah.',
  'İstiklal Mah.',
];

const RISK_META = {
  cok_yuksek: { label: 'Çok Yüksek Risk', badge: 'badge-danger', color: '#dc2626' },
  yuksek: { label: 'Yüksek Risk', badge: 'badge-warn', color: '#ea580c' },
  orta: { label: 'Orta Risk', badge: 'badge-info', color: '#2563eb' },
  dusk_yeni: { label: 'Düşük / Yeni', badge: 'badge-ok', color: '#059669' },
};

const STAGE_COLOR = {
  basvuru: '#64748b',
  risk_tespiti: '#f59e0b',
  kesinlesme: '#ea580c',
  uzlasma: '#2563eb',
  tahliye: '#dc2626',
  yikim: '#9333ea',
  proje_ruhsat: '#0891b2',
  insaat: '#0284c7',
  iskan_teslim: '#059669',
};

const AID_LABEL = {
  odeniyor: { text: 'Ödeniyor', badge: 'badge-ok' },
  onay_bekliyor: { text: 'Onay Bekliyor', badge: 'badge-warn' },
  basvurulmadi: { text: 'Başvurulmadı', badge: 'badge-neutral' },
  tamamlandi: { text: 'Tamamlandı', badge: 'badge-info' },
};

const RESULT_META = {
  uygun: { text: 'Uygun', badge: 'badge-ok' },
  eksik_var: { text: 'Eksik Var', badge: 'badge-warn' },
  kritik: { text: 'Kritik Bulgu', badge: 'badge-danger' },
};

const ZONES = [
  { name: 'Cumhuriyet Mah.', x: 20, y: 46, w: 242, h: 186, riskHint: 'Yüksek Sıvılaşma' },
  { name: 'Merkez Mah.', x: 279, y: 46, w: 242, h: 186, riskHint: 'Yoğun Yapı Stoğu' },
  { name: 'Atatürk Mah.', x: 538, y: 46, w: 242, h: 186, riskHint: 'Orta Zemin' },
  { name: 'Yenişehir Mah.', x: 20, y: 256, w: 242, h: 206, riskHint: '1980 Öncesi Stok' },
  { name: 'Fatih Mah.', x: 279, y: 256, w: 242, h: 206, riskHint: 'Alüvyon Zemin (ZE)' },
  { name: 'İstiklal Mah.', x: 538, y: 256, w: 242, h: 206, riskHint: 'Dönüşüm Koridoru' },
];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTL(val) {
  return `${Number(val || 0).toLocaleString('tr-TR')} TL`;
}

function stageLabel(stageId) {
  const found = state.bootstrap?.stages?.find((s) => s.id === stageId);
  return found ? found.label : stageId;
}

function stageShort(stageId) {
  const found = state.bootstrap?.stages?.find((s) => s.id === stageId);
  return found ? found.short : stageId;
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status} hatası`);
  }
  return data;
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('global-status');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4200);
}

function populateSelectOptions() {
  const mahalles = MAHALLE_LIST;
  const stages = state.bootstrap?.stages || [];
  const projects = state.bootstrap?.projects || [];

  const filterMahalle = document.getElementById('filter-mahalle');
  filterMahalle.innerHTML =
    '<option value="">Tüm Mahalleler</option>' +
    mahalles.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  filterMahalle.value = state.filters.mahalle;

  const filterStage = document.getElementById('filter-stage');
  filterStage.innerHTML =
    '<option value="">Tüm Aşamalar</option>' +
    stages.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`).join('');
  filterStage.value = state.filters.stage;

  const npMahalle = document.getElementById('np-mahalle');
  npMahalle.innerHTML = mahalles
    .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`)
    .join('');

  const drawerStage = document.getElementById('drawer-stage-select');
  drawerStage.innerHTML = stages
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`)
    .join('');

  const projectOpts = projects
    .map((p) => `<option value="${p.id}">${escapeHtml(p.code)} — ${escapeHtml(p.name)}</option>`)
    .join('');

  const ownerFilterProj = document.getElementById('owner-filter-project');
  ownerFilterProj.innerHTML = '<option value="">Tüm Projeler</option>' + projectOpts;
  ownerFilterProj.value = state.ownerFilters.projectId;

  const inspFilterProj = document.getElementById('insp-filter-project');
  inspFilterProj.innerHTML = '<option value="">Tüm Projeler</option>' + projectOpts;
  inspFilterProj.value = state.inspectionFilters.projectId;

  document.getElementById('no-project').innerHTML = projectOpts;
  document.getElementById('ni-project').innerHTML = projectOpts;
}

function getFilteredProjects() {
  const projects = state.bootstrap?.projects || [];
  const q = state.searchQuery.trim().toLocaleLowerCase('tr-TR');

  return projects.filter((p) => {
    if (q) {
      const hay = `${p.code} ${p.name} ${p.mahalle} ${p.ada} ${p.parsel} ${p.address}`.toLocaleLowerCase('tr-TR');
      if (!hay.includes(q)) return false;
    }
    if (state.filters.mahalle && p.mahalle !== state.filters.mahalle) return false;
    if (state.filters.stage && p.stage !== state.filters.stage) return false;
    if (state.filters.risk && p.risk_level !== state.filters.risk) return false;
    if (state.filters.consensus === 'reached' && !p.salt_cogunluk_ok) return false;
    if (state.filters.consensus === 'pending' && p.salt_cogunluk_ok) return false;
    return true;
  });
}

function renderDashboard() {
  const { summary, stageCounts, mahalleStats, alerts } = state.bootstrap;

  document.getElementById('kpi-buildings').textContent = String(summary.total_buildings);
  document.getElementById('kpi-high-risk').textContent = `Yüksek / Çok Yüksek Riskli: ${summary.high_risk_buildings}`;
  document.getElementById('kpi-units').textContent = String(summary.total_units);
  document.getElementById('kpi-residents').textContent = `Etkilenen Vatandaş: ${summary.total_residents}`;
  document.getElementById('kpi-consensus').textContent = `${summary.salt_cogunluk_reached} / ${summary.total_buildings}`;
  document.getElementById('kpi-completed').textContent = `İskan & Teslim Tamamlanan: ${summary.completed_projects}`;
  document.getElementById('kpi-aid').textContent = formatTL(summary.total_monthly_aid_tl);
  document.getElementById('kpi-aid-count').textContent = `Aktif Kira Yardımı Alan: ${summary.active_rent_aid_beneficiaries} kişi`;

  const maxCount = Math.max(1, ...stageCounts.map((s) => s.count));
  const funnelEl = document.getElementById('stage-funnel');
  funnelEl.innerHTML = stageCounts
    .map((s) => {
      const pct = Math.round((s.count / maxCount) * 100);
      return `
        <button type="button" class="funnel-row" data-funnel-stage="${escapeHtml(s.id)}">
          <span>${escapeHtml(s.label)}</span>
          <span class="funnel-track" aria-hidden="true">
            <span class="funnel-bar" style="width:${pct}%; display:block; background:${STAGE_COLOR[s.id] || '#1d4ed8'}"></span>
          </span>
          <span class="funnel-count">${s.count}</span>
        </button>
      `;
    })
    .join('');

  const alertsBadge = document.getElementById('alerts-count-badge');
  alertsBadge.textContent = `${alerts.length} Uyarı`;

  const alertsEl = document.getElementById('alerts-list');
  if (alerts.length === 0) {
    alertsEl.innerHTML = '<p class="card-hint">Acil işlem bekleyen dosya bulunmamaktadır.</p>';
  } else {
    alertsEl.innerHTML = alerts
      .map((a) => {
        const badgeCls =
          a.severity === 'kritik' ? 'badge-danger' : a.severity === 'uyari' ? 'badge-warn' : 'badge-info';
        const sevLabel =
          a.severity === 'kritik' ? 'Kritik' : a.severity === 'uyari' ? 'Uyarı' : 'Bilgi';
        return `
          <button type="button" class="alert-item" data-open-project="${a.project_id}">
            <div class="alert-item-top">
              <strong>${escapeHtml(a.code)} — ${escapeHtml(a.name)}</strong>
              <span class="badge ${badgeCls}">${sevLabel}</span>
            </div>
            <span>${escapeHtml(a.title)}</span>
            <span class="card-hint">${escapeHtml(a.mahalle)} • ${escapeHtml(a.detail)}</span>
          </button>
        `;
      })
      .join('');
  }

  const mBody = document.getElementById('mahalle-table-body');
  mBody.innerHTML = mahalleStats
    .map(
      (m) => `
      <tr>
        <td><strong>${escapeHtml(m.mahalle)}</strong></td>
        <td>${m.project_count}</td>
        <td>${m.unit_count}</td>
        <td><span class="badge ${m.high_risk_count > 0 ? 'badge-danger' : 'badge-ok'}">${m.high_risk_count}</span></td>
        <td>%${m.avg_consensus_pct}</td>
      </tr>
    `
    )
    .join('');
}

function parcelFillColor(p) {
  if (state.mapColorMode === 'risk') {
    return RISK_META[p.risk_level]?.color || '#64748b';
  }
  if (state.mapColorMode === 'consensus') {
    if (p.salt_cogunluk_ok) return '#059669';
    if (p.consensus_pct >= 35) return '#d97706';
    return '#dc2626';
  }
  return STAGE_COLOR[p.stage] || '#1d4ed8';
}

function renderMap() {
  const svg = document.getElementById('cadastral-svg');
  const projects = getFilteredProjects();
  const z = state.mapZoom;
  const vbW = Math.round(800 / z);
  const vbH = Math.round(500 / z);
  const vbX = Math.round((800 - vbW) / 2);
  const vbY = Math.round((500 - vbH) / 2);
  svg.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`);

  let markup = `
    <rect x="0" y="0" width="800" height="500" fill="#e8edf3"/>
    <!-- Ana ulaşım aksları -->
    <rect x="0" y="238" width="800" height="12" fill="#cbd5e1"/>
    <rect x="266" y="34" width="10" height="440" fill="#cbd5e1"/>
    <rect x="524" y="34" width="10" height="440" fill="#cbd5e1"/>
    <text x="400" y="22" text-anchor="middle" font-size="13" font-weight="700" fill="#0f2942">
      BELEDİYE KENTSEL DÖNÜŞÜM ADA / PARSEL BİLGİ SİSTEMİ
    </text>
  `;

  if (state.showHazardLayer) {
    markup += `
      <g opacity="0.72">
        <path d="M 15 110 Q 250 185 450 285 T 785 370" fill="none" stroke="#b91c1c" stroke-width="5" stroke-dasharray="10 6"/>
        <ellipse cx="395" cy="340" rx="135" ry="62" fill="#fecaca" opacity="0.45" stroke="#dc2626" stroke-dasharray="4 4"/>
        <text x="645" y="318" font-size="10" font-weight="700" fill="#991b1b">ZE Alüvyon &amp; Fay Koridoru</text>
      </g>
    `;
  }

  for (const zone of ZONES) {
    markup += `
      <rect x="${zone.x}" y="${zone.y}" width="${zone.w}" height="${zone.h}" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"/>
      <text x="${zone.x + 10}" y="${zone.y + 18}" font-size="11.5" font-weight="700" fill="#0f2942">${escapeHtml(zone.name)}</text>
      <text x="${zone.x + zone.w - 8}" y="${zone.y + 18}" text-anchor="end" font-size="9.5" fill="#475569">${escapeHtml(zone.riskHint)}</text>
    `;
  }

  for (const p of projects) {
    const fill = parcelFillColor(p);
    const selectedCls = state.selectedMapProjectId === p.id ? 'is-selected' : '';
    const aria = `${p.name}, ${p.mahalle}, Ada ${p.ada} Parsel ${p.parsel}, Aşama ${stageShort(p.stage)}, Uzlaşma yüzde ${p.consensus_pct}`;
    markup += `
      <g class="parcel-group ${selectedCls}" role="button" tabindex="0" data-map-project="${p.id}" aria-label="${escapeHtml(aria)}">
        <rect class="parcel-rect" x="${p.map_x}" y="${p.map_y}" width="${p.map_w}" height="${p.map_h}" rx="5" fill="${fill}" fill-opacity="0.88" stroke="#ffffff" stroke-width="2"/>
        <text x="${p.map_x + p.map_w / 2}" y="${p.map_y + 22}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ffffff">${escapeHtml(p.ada)}/${escapeHtml(p.parsel)}</text>
        <text x="${p.map_x + p.map_w / 2}" y="${p.map_y + 37}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#ffffff">${escapeHtml(p.name.slice(0, 14))}</text>
        <text x="${p.map_x + p.map_w / 2}" y="${p.map_y + 51}" text-anchor="middle" font-size="9" fill="#f8fafc">%${p.consensus_pct} Uzlaşma</text>
      </g>
    `;
  }

  svg.innerHTML = markup;

  const legendEl = document.getElementById('map-legend');
  if (state.mapColorMode === 'risk') {
    legendEl.innerHTML = Object.entries(RISK_META)
      .map(
        ([, meta]) =>
          `<span class="legend-item"><span class="legend-swatch" style="background:${meta.color}"></span>${meta.label}</span>`
      )
      .join('');
  } else if (state.mapColorMode === 'consensus') {
    legendEl.innerHTML = `
      <span class="legend-item"><span class="legend-swatch" style="background:#059669"></span>%50+1 Salt Çoğunluk Sağlandı</span>
      <span class="legend-item"><span class="legend-swatch" style="background:#d97706"></span>%35–%50 Görüşülüyor</span>
      <span class="legend-item"><span class="legend-swatch" style="background:#dc2626"></span>%35 Altı / İtiraz Yoğun</span>
    `;
  } else {
    legendEl.innerHTML = state.bootstrap.stages
      .map(
        (s) =>
          `<span class="legend-item"><span class="legend-swatch" style="background:${STAGE_COLOR[s.id]}"></span>${escapeHtml(s.short)}</span>`
      )
      .join('');
  }

  renderMapSidebar();
}

function renderMapSidebar() {
  const panel = document.getElementById('map-selected-panel');
  const proj = state.bootstrap.projects.find((p) => p.id === state.selectedMapProjectId);
  if (!proj) {
    panel.className = 'map-selected-empty';
    panel.textContent =
      'Harita üzerinden bir ada/parsel seçtiğinizde teknik yapı verileri, %50+1 uzlaşma durumu ve hızlı işlem bağlantısı burada görüntülenir.';
    return;
  }

  const risk = RISK_META[proj.risk_level] || { label: proj.risk_level, badge: 'badge-neutral' };
  panel.className = '';
  panel.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:10px;">
      <div>
        <span class="meta-pill">${escapeHtml(proj.code)}</span>
        <h4 style="margin:6px 0 2px; font-size:1.1rem; color:#0f2942;">${escapeHtml(proj.name)}</h4>
        <p style="margin:0; font-size:0.86rem; color:#475569;">${escapeHtml(proj.mahalle)} • Ada ${escapeHtml(proj.ada)} / Parsel ${escapeHtml(proj.parsel)}</p>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <span class="badge ${risk.badge}">${escapeHtml(risk.label)} (Skor: ${proj.risk_score})</span>
        <span class="badge ${proj.salt_cogunluk_ok ? 'badge-ok' : 'badge-warn'}">%${proj.consensus_pct} Arsa Payı</span>
      </div>
      <div class="tech-grid" style="grid-template-columns:1fr 1fr;">
        <div class="tech-item"><span>Aşama</span><strong>${escapeHtml(stageShort(proj.stage))}</strong></div>
        <div class="tech-item"><span>Yapım / Beton</span><strong>${proj.construct_year} / ${escapeHtml(proj.concrete_grade)}</strong></div>
        <div class="tech-item"><span>Zemin Sınıfı</span><strong>${escapeHtml(proj.soil_class)}</strong></div>
        <div class="tech-item"><span>Bölüm / Nüfus</span><strong>${proj.unit_count} / ${proj.resident_count}</strong></div>
      </div>
      <p style="margin:0; font-size:0.85rem; color:#334155;">${escapeHtml(proj.notes)}</p>
      <button type="button" class="btn btn-primary" data-open-project="${proj.id}">
        Tam Dosyayı Aç &amp; Yönet
      </button>
    </div>
  `;
}

function renderProjects() {
  const projects = getFilteredProjects();
  const tableCard = document.getElementById('projects-table-card');
  const kanbanWrap = document.getElementById('projects-kanban-wrap');

  if (state.inventoryMode === 'table') {
    tableCard.hidden = false;
    kanbanWrap.hidden = true;
    const tbody = document.getElementById('projects-table-body');
    if (projects.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="8" style="text-align:center; padding:24px;">Seçilen filtrelere uygun proje dosyası bulunamadı.</td></tr>';
      return;
    }

    tbody.innerHTML = projects
      .map((p) => {
        const risk = RISK_META[p.risk_level] || { label: p.risk_level, badge: 'badge-neutral' };
        const consBadge = p.salt_cogunluk_ok ? 'badge-ok' : 'badge-warn';
        const statusInfo =
          p.stage === 'insaat' || p.stage === 'iskan_teslim'
            ? `İnşaat: %${p.construction_pct}`
            : p.cutoffs_ready
            ? 'Altyapı Kesimi Hazır'
            : `${p.elec_cut + p.water_cut + p.gas_cut + p.asbestos_cleared}/4 Güvenlik`;

        return `
          <tr>
            <td><strong>${escapeHtml(p.code)}</strong></td>
            <td>
              <strong>${escapeHtml(p.name)}</strong>
              <div class="card-hint">${p.unit_count} Daire • ${p.construct_year} (${escapeHtml(p.concrete_grade)})</div>
            </td>
            <td>${escapeHtml(p.mahalle)}<div class="card-hint">Ada ${escapeHtml(p.ada)} / Parsel ${escapeHtml(p.parsel)}</div></td>
            <td><span class="badge ${risk.badge}">${escapeHtml(risk.label)} (${p.risk_score})</span></td>
            <td><span class="badge badge-info">${escapeHtml(stageShort(p.stage))}</span></td>
            <td><span class="badge ${consBadge}">%${p.consensus_pct} ${p.salt_cogunluk_ok ? '(50+1 OK)' : ''}</span></td>
            <td>${escapeHtml(statusInfo)}</td>
            <td>
              <button type="button" class="btn btn-outline btn-sm" data-open-project="${p.id}">Dosyayı Aç</button>
            </td>
          </tr>
        `;
      })
      .join('');
  } else {
    tableCard.hidden = true;
    kanbanWrap.hidden = false;
    kanbanWrap.innerHTML = state.bootstrap.stages
      .map((st) => {
        const items = projects.filter((p) => p.stage === st.id);
        return `
          <div class="kanban-col">
            <div class="kanban-col-header">
              <span>${escapeHtml(st.label)}</span>
              <span class="meta-pill">${items.length}</span>
            </div>
            ${
              items.length === 0
                ? '<p class="card-hint">Kayıt yok</p>'
                : items
                    .map(
                      (p) => `
                  <button type="button" class="kanban-card" data-open-project="${p.id}">
                    <strong>${escapeHtml(p.name)}</strong>
                    <span class="card-hint">${escapeHtml(p.code)} • ${escapeHtml(p.mahalle)}</span>
                    <span class="card-hint">Ada ${escapeHtml(p.ada)}/${escapeHtml(p.parsel)} • %${p.consensus_pct} Uzlaşma</span>
                  </button>
                `
                    )
                    .join('')
            }
          </div>
        `;
      })
      .join('');
  }
}

function getFilteredOwners() {
  const owners = state.bootstrap?.owners || [];
  const q = state.searchQuery.trim().toLocaleLowerCase('tr-TR');
  return owners.filter((o) => {
    if (q) {
      const hay = `${o.full_name} ${o.project_code} ${o.project_name} ${o.unit_label}`.toLocaleLowerCase('tr-TR');
      if (!hay.includes(q)) return false;
    }
    if (state.ownerFilters.projectId && String(o.project_id) !== state.ownerFilters.projectId) return false;
    if (state.ownerFilters.consensus && o.consensus_status !== state.ownerFilters.consensus) return false;
    if (state.ownerFilters.aid && o.rent_aid_status !== state.ownerFilters.aid) return false;
    return true;
  });
}

function renderOwners() {
  const owners = getFilteredOwners();
  const tbody = document.getElementById('owners-table-body');
  if (owners.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="8" style="text-align:center; padding:24px;">Filtreye uygun hak sahibi kaydı bulunamadı.</td></tr>';
    return;
  }

  tbody.innerHTML = owners
    .map((o) => {
      const sharePct =
        o.role === 'malik' && Number(o.share_den) > 0
          ? `%${((Number(o.share_num) / Number(o.share_den)) * 100).toFixed(1)}`
          : '— (Kiracı)';
      const aidMeta = AID_LABEL[o.rent_aid_status] || { text: o.rent_aid_status, badge: 'badge-neutral' };
      return `
        <tr>
          <td>
            <strong>${escapeHtml(o.full_name)}</strong>
            <div class="card-hint">TC: ${escapeHtml(o.tc_masked)} • ${escapeHtml(o.phone)}</div>
          </td>
          <td>
            <button type="button" class="btn-chip" data-open-project="${o.project_id}">${escapeHtml(o.project_code)}</button>
            <div class="card-hint">${escapeHtml(o.project_name)} • ${escapeHtml(o.unit_label)}</div>
          </td>
          <td>${o.role === 'malik' ? 'Kat Maliki' : 'Kiracı'}</td>
          <td>${sharePct}</td>
          <td>
            <select
              class="form-select"
              aria-label="${escapeHtml(o.full_name)} uzlaşma durumu"
              data-owner-consensus="${o.id}"
            >
              <option value="kabul" ${o.consensus_status === 'kabul' ? 'selected' : ''}>Uzlaştı</option>
              <option value="gorusuluyor" ${o.consensus_status === 'gorusuluyor' ? 'selected' : ''}>Görüşülüyor</option>
              <option value="itiraz" ${o.consensus_status === 'itiraz' ? 'selected' : ''}>İtiraz</option>
            </select>
          </td>
          <td>
            <label class="checkbox-pill" style="min-height:36px;">
              <input
                type="checkbox"
                data-owner-evac="${o.id}"
                aria-label="${escapeHtml(o.full_name)} tahliye durumu"
                ${o.evacuated ? 'checked' : ''}
              >
              <span>${o.evacuated ? 'Tahliye' : 'İkamet'}</span>
            </label>
          </td>
          <td>
            <select
              class="form-select"
              aria-label="${escapeHtml(o.full_name)} kira yardımı durumu"
              data-owner-aid="${o.id}"
            >
              <option value="odeniyor" ${o.rent_aid_status === 'odeniyor' ? 'selected' : ''}>Ödeniyor</option>
              <option value="onay_bekliyor" ${o.rent_aid_status === 'onay_bekliyor' ? 'selected' : ''}>Onay Bekliyor</option>
              <option value="basvurulmadi" ${o.rent_aid_status === 'basvurulmadi' ? 'selected' : ''}>Başvurulmadı</option>
              <option value="tamamlandi" ${o.rent_aid_status === 'tamamlandi' ? 'selected' : ''}>Tamamlandı</option>
            </select>
          </td>
          <td>
            <span class="badge ${aidMeta.badge}">${formatTL(o.monthly_aid_tl)}</span>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderInspections() {
  const list = state.bootstrap.inspections.filter((ins) => {
    if (state.inspectionFilters.projectId && String(ins.project_id) !== state.inspectionFilters.projectId) {
      return false;
    }
    if (state.inspectionFilters.result && ins.result_status !== state.inspectionFilters.result) {
      return false;
    }
    return true;
  });

  const container = document.getElementById('inspections-list');
  if (list.length === 0) {
    container.innerHTML = '<div class="card">Seçilen kriterlere uygun saha tutanağı bulunamadı.</div>';
    return;
  }

  container.innerHTML = list
    .map((ins) => {
      const resMeta = RESULT_META[ins.result_status] || { text: ins.result_status, badge: 'badge-neutral' };
      return `
        <article class="inspection-card">
          <div class="alert-item-top">
            <span class="meta-pill">${escapeHtml(ins.project_code)} • ${escapeHtml(ins.inspected_at)}</span>
            <span class="badge ${resMeta.badge}">${escapeHtml(resMeta.text)}</span>
          </div>
          <h3 style="margin:0; font-size:1rem; color:#0f2942;">${escapeHtml(ins.inspection_type)}</h3>
          <p style="margin:0; font-size:0.86rem; color:#475569;">${escapeHtml(ins.project_name)} (${escapeHtml(ins.project_mahalle)})</p>
          <p style="margin:4px 0; font-size:0.9rem;">${escapeHtml(ins.summary)}</p>
          <div class="alert-item-top" style="margin-top:auto; padding-top:6px; border-top:1px solid #e2e8f0;">
            <span class="card-hint">Denetçi: ${escapeHtml(ins.inspector)}</span>
            <button type="button" class="btn btn-outline btn-sm" data-open-project="${ins.project_id}">Dosyayı Aç</button>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderActiveView() {
  if (!state.bootstrap) return;
  renderDashboard();
  renderMap();
  renderProjects();
  renderOwners();
  renderInspections();
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.hidden = sec.id !== `view-${viewName}`;
  });
}

function renderProjectDrawer(detail) {
  const { project, owners, logs } = detail;
  state.activeDrawerProjectId = project.id;

  document.getElementById('drawer-code').textContent = project.code;
  document.getElementById('drawer-title').textContent = project.name;
  document.getElementById('drawer-subtitle').textContent = `${project.mahalle} • Ada ${project.ada} / Parsel ${project.parsel} • ${project.address}`;

  const alertBox = document.getElementById('drawer-guardrail-alert');
  alertBox.hidden = true;
  alertBox.textContent = '';

  const risk = RISK_META[project.risk_level] || { label: project.risk_level, badge: 'badge-neutral' };
  document.getElementById('drawer-tech-grid').innerHTML = `
    <div class="tech-item"><span>Risk Durumu</span><strong>${escapeHtml(risk.label)} (${project.risk_score})</strong></div>
    <div class="tech-item"><span>Yapım / Beton</span><strong>${project.construct_year} / ${escapeHtml(project.concrete_grade)}</strong></div>
    <div class="tech-item"><span>Zemin Sınıfı</span><strong>${escapeHtml(project.soil_class)}</strong></div>
    <div class="tech-item"><span>Bağımsız Bölüm</span><strong>${project.unit_count} (${project.commercial_count} İşyeri)</strong></div>
    <div class="tech-item"><span>Etkilenen Nüfus</span><strong>${project.resident_count} Kişi</strong></div>
    <div class="tech-item"><span>Aylık Kira Yardımı</span><strong>${formatTL(project.monthly_rent_aid_total_tl)}</strong></div>
  `;

  document.getElementById('drawer-stage-select').value = project.stage;

  const currentIdx = state.bootstrap.stages.findIndex((s) => s.id === project.stage);
  document.getElementById('drawer-stepper').innerHTML = state.bootstrap.stages
    .map((s, idx) => {
      const cls = idx < currentIdx ? 'is-done' : idx === currentIdx ? 'is-current' : '';
      return `<div class="step-dot ${cls}" title="${escapeHtml(s.label)}"></div>`;
    })
    .join('');

  document.getElementById('chk-elec').checked = Boolean(project.elec_cut);
  document.getElementById('chk-water').checked = Boolean(project.water_cut);
  document.getElementById('chk-gas').checked = Boolean(project.gas_cut);
  document.getElementById('chk-asbestos').checked = Boolean(project.asbestos_cleared);
  document.getElementById('chk-evac').checked = Boolean(project.evac_complete);

  const badgeEl = document.getElementById('drawer-consensus-badge');
  badgeEl.className = `badge ${project.salt_cogunluk_ok ? 'badge-ok' : 'badge-warn'}`;
  badgeEl.textContent = project.salt_cogunluk_ok ? '50+1 Salt Çoğunluk Sağlandı' : 'Salt Çoğunluk Bekleniyor';

  const fillEl = document.getElementById('drawer-consensus-fill');
  fillEl.style.width = `${Math.min(100, project.consensus_pct)}%`;
  fillEl.classList.toggle('is-ok', project.salt_cogunluk_ok);
  document.getElementById('drawer-consensus-text').textContent = `%${project.consensus_pct} Uzlaşma`;

  const ownersListEl = document.getElementById('drawer-owners-list');
  if (owners.length === 0) {
    ownersListEl.innerHTML = '<p class="card-hint">Bu dosya için kayıtlı hak sahibi yok.</p>';
  } else {
    ownersListEl.innerHTML = owners
      .map((o) => {
        const shareTxt =
          o.role === 'malik' ? `${o.share_num}/${o.share_den} Pay` : 'Kiracı';
        return `
          <div class="drawer-owner-row">
            <div>
              <strong>${escapeHtml(o.full_name)}</strong>
              <div class="card-hint">${escapeHtml(o.unit_label)} • ${escapeHtml(shareTxt)}</div>
            </div>
            <div class="owner-btn-group" role="group" aria-label="${escapeHtml(o.full_name)} uzlaşma seçimi">
              <button type="button" class="btn-chip ${o.consensus_status === 'kabul' ? 'is-active-ok' : ''}" data-drawer-owner="${o.id}" data-status="kabul">Uzlaştı</button>
              <button type="button" class="btn-chip ${o.consensus_status === 'gorusuluyor' ? 'is-active-warn' : ''}" data-drawer-owner="${o.id}" data-status="gorusuluyor">Görüşülüyor</button>
              <button type="button" class="btn-chip ${o.consensus_status === 'itiraz' ? 'is-active-danger' : ''}" data-drawer-owner="${o.id}" data-status="itiraz">İtiraz</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  document.getElementById('drawer-construction-pct').value = project.construction_pct;
  document.getElementById('drawer-deadline').value = project.deadline_date || '';
  document.getElementById('drawer-contractor').value = project.contractor || '';
  document.getElementById('drawer-notes').value = project.notes || '';

  const logsEl = document.getElementById('drawer-logs-list');
  logsEl.innerHTML =
    logs.length === 0
      ? '<li>Henüz işlem kaydı bulunmuyor.</li>'
      : logs
          .map(
            (l) => `<li><strong>${escapeHtml(l.created_at)}</strong> (${escapeHtml(l.actor)}): ${escapeHtml(l.action_text)}</li>`
          )
          .join('');
}

async function openProjectDrawer(projectId) {
  try {
    const detail = await apiFetch(`/api/projects/${projectId}`);
    renderProjectDrawer(detail);
    document.getElementById('drawer-backdrop').hidden = false;
    const drawer = document.getElementById('project-drawer');
    drawer.hidden = false;
    drawer.focus();
  } catch (err) {
    showToast(err.message);
  }
}

function closeProjectDrawer() {
  document.getElementById('drawer-backdrop').hidden = true;
  document.getElementById('project-drawer').hidden = true;
  state.activeDrawerProjectId = null;
}

function openModal(id) {
  document.getElementById(id).hidden = false;
}

function closeModal(id) {
  document.getElementById(id).hidden = true;
}

function exportOwnersCsv() {
  const owners = getFilteredOwners();
  const header = ['Proje Kodu', 'Proje Adi', 'Ad Soyad', 'TC Maskeli', 'Statu', 'Bolum', 'Arsa Payi', 'Uzlasma', 'Kira Yardimi', 'Aylik TL'];
  const rows = owners.map((o) => [
    o.project_code,
    o.project_name,
    o.full_name,
    o.tc_masked,
    o.role,
    o.unit_label,
    o.role === 'malik' ? `${o.share_num}/${o.share_den}` : '0',
    o.consensus_status,
    o.rent_aid_status,
    o.monthly_aid_tl,
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'kentsel-donusum-hak-sahipleri.csv';
  link.click();
  URL.revokeObjectURL(url);
  showToast(`${owners.length} hak sahibi kaydı CSV olarak indirildi.`);
}

async function refreshBootstrap() {
  state.bootstrap = await apiFetch('/api/bootstrap');
  populateSelectOptions();
  renderActiveView();
}

function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.getElementById('global-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderActiveView();
  });

  document.getElementById('filter-mahalle').addEventListener('change', (e) => {
    state.filters.mahalle = e.target.value;
    renderActiveView();
  });
  document.getElementById('filter-stage').addEventListener('change', (e) => {
    state.filters.stage = e.target.value;
    renderActiveView();
  });
  document.getElementById('filter-risk').addEventListener('change', (e) => {
    state.filters.risk = e.target.value;
    renderActiveView();
  });
  document.getElementById('filter-consensus').addEventListener('change', (e) => {
    state.filters.consensus = e.target.value;
    renderActiveView();
  });
  document.getElementById('btn-clear-filters').addEventListener('click', () => {
    state.filters = { mahalle: '', stage: '', risk: '', consensus: '' };
    state.searchQuery = '';
    document.getElementById('global-search').value = '';
    populateSelectOptions();
    renderActiveView();
  });

  document.getElementById('btn-mode-table').addEventListener('click', () => {
    state.inventoryMode = 'table';
    document.getElementById('btn-mode-table').className = 'btn btn-primary btn-sm';
    document.getElementById('btn-mode-kanban').className = 'btn btn-outline btn-sm';
    renderProjects();
  });
  document.getElementById('btn-mode-kanban').addEventListener('click', () => {
    state.inventoryMode = 'kanban';
    document.getElementById('btn-mode-kanban').className = 'btn btn-primary btn-sm';
    document.getElementById('btn-mode-table').className = 'btn btn-outline btn-sm';
    renderProjects();
  });

  // Map controls
  document.getElementById('map-color-mode').addEventListener('change', (e) => {
    state.mapColorMode = e.target.value;
    renderMap();
  });
  document.getElementById('toggle-hazard-layer').addEventListener('change', (e) => {
    state.showHazardLayer = e.target.checked;
    renderMap();
  });
  document.getElementById('btn-zoom-in').addEventListener('click', () => {
    state.mapZoom = Math.min(1.6, Number((state.mapZoom + 0.15).toFixed(2)));
    renderMap();
  });
  document.getElementById('btn-zoom-out').addEventListener('click', () => {
    state.mapZoom = Math.max(0.85, Number((state.mapZoom - 0.15).toFixed(2)));
    renderMap();
  });
  document.getElementById('btn-zoom-reset').addEventListener('click', () => {
    state.mapZoom = 1;
    renderMap();
  });

  const svg = document.getElementById('cadastral-svg');
  svg.addEventListener('click', (e) => {
    const group = e.target.closest('[data-map-project]');
    if (!group) return;
    state.selectedMapProjectId = Number(group.dataset.mapProject);
    renderMap();
  });
  svg.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const group = e.target.closest('[data-map-project]');
    if (!group) return;
    e.preventDefault();
    state.selectedMapProjectId = Number(group.dataset.mapProject);
    renderMap();
  });

  // Delegated open-project & funnel clicks
  document.body.addEventListener('click', (e) => {
    const openBtn = e.target.closest('[data-open-project]');
    if (openBtn) {
      openProjectDrawer(Number(openBtn.dataset.openProject));
      return;
    }
    const funnelBtn = e.target.closest('[data-funnel-stage]');
    if (funnelBtn) {
      state.filters.stage = funnelBtn.dataset.funnelStage;
      populateSelectOptions();
      switchView('projects');
      renderActiveView();
    }
  });

  // Owner filters & live edits
  document.getElementById('owner-filter-project').addEventListener('change', (e) => {
    state.ownerFilters.projectId = e.target.value;
    renderOwners();
  });
  document.getElementById('owner-filter-consensus').addEventListener('change', (e) => {
    state.ownerFilters.consensus = e.target.value;
    renderOwners();
  });
  document.getElementById('owner-filter-aid').addEventListener('change', (e) => {
    state.ownerFilters.aid = e.target.value;
    renderOwners();
  });
  document.getElementById('btn-export-owners-csv').addEventListener('click', exportOwnersCsv);

  document.getElementById('owners-table-body').addEventListener('change', async (e) => {
    const target = e.target;
    try {
      let ownerId = null;
      const patch = {};
      if (target.dataset.ownerConsensus) {
        ownerId = target.dataset.ownerConsensus;
        patch.consensus_status = target.value;
      } else if (target.dataset.ownerEvac) {
        ownerId = target.dataset.ownerEvac;
        patch.evacuated = target.checked;
      } else if (target.dataset.ownerAid) {
        ownerId = target.dataset.ownerAid;
        patch.rent_aid_status = target.value;
      }
      if (!ownerId) return;
      const res = await apiFetch(`/api/owners/${ownerId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      state.bootstrap = res.bootstrap;
      renderActiveView();
      showToast('Hak sahibi kaydı ve %50+1 uzlaşma oranı güncellendi.');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Inspection filters
  document.getElementById('insp-filter-project').addEventListener('change', (e) => {
    state.inspectionFilters.projectId = e.target.value;
    renderInspections();
  });
  document.getElementById('insp-filter-result').addEventListener('change', (e) => {
    state.inspectionFilters.result = e.target.value;
    renderInspections();
  });

  // Drawer interactions
  document.getElementById('btn-close-drawer').addEventListener('click', closeProjectDrawer);
  document.getElementById('drawer-backdrop').addEventListener('click', closeProjectDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.activeDrawerProjectId) {
      closeProjectDrawer();
    }
  });

  document.getElementById('btn-save-stage').addEventListener('click', async () => {
    if (!state.activeDrawerProjectId) return;
    const nextStage = document.getElementById('drawer-stage-select').value;
    const alertBox = document.getElementById('drawer-guardrail-alert');
    alertBox.hidden = true;
    try {
      const res = await apiFetch(`/api/projects/${state.activeDrawerProjectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage: nextStage }),
      });
      state.bootstrap = res.bootstrap;
      renderProjectDrawer(res);
      renderActiveView();
      showToast(`Süreç aşaması güncellendi: ${stageLabel(nextStage)}`);
    } catch (err) {
      alertBox.textContent = err.message;
      alertBox.hidden = false;
      document.getElementById('drawer-stage-select').value =
        state.bootstrap.projects.find((p) => p.id === state.activeDrawerProjectId)?.stage || nextStage;
    }
  });

  const checklistPairs = [
    ['chk-elec', 'elec_cut'],
    ['chk-water', 'water_cut'],
    ['chk-gas', 'gas_cut'],
    ['chk-asbestos', 'asbestos_cleared'],
    ['chk-evac', 'evac_complete'],
  ];
  for (const [elId, field] of checklistPairs) {
    document.getElementById(elId).addEventListener('change', async (e) => {
      if (!state.activeDrawerProjectId) return;
      try {
        const res = await apiFetch(`/api/projects/${state.activeDrawerProjectId}`, {
          method: 'PATCH',
          body: JSON.stringify({ [field]: e.target.checked }),
        });
        state.bootstrap = res.bootstrap;
        renderProjectDrawer(res);
        renderActiveView();
        showToast('Altyapı ve tahliye güvenlik kontrolü kaydedildi.');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  document.getElementById('drawer-owners-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-drawer-owner]');
    if (!btn) return;
    const ownerId = btn.dataset.drawerOwner;
    const status = btn.dataset.status;
    try {
      const res = await apiFetch(`/api/owners/${ownerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ consensus_status: status }),
      });
      state.bootstrap = res.bootstrap;
      renderProjectDrawer(res.projectDetail);
      renderActiveView();
      showToast(`Uzlaşma durumu güncellendi (%${res.projectDetail.project.consensus_pct}).`);
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('btn-save-project-meta').addEventListener('click', async () => {
    if (!state.activeDrawerProjectId) return;
    try {
      const res = await apiFetch(`/api/projects/${state.activeDrawerProjectId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          construction_pct: Number(document.getElementById('drawer-construction-pct').value || 0),
          deadline_date: document.getElementById('drawer-deadline').value,
          contractor: document.getElementById('drawer-contractor').value,
          notes: document.getElementById('drawer-notes').value,
        }),
      });
      state.bootstrap = res.bootstrap;
      renderProjectDrawer(res);
      renderActiveView();
      showToast('Proje detay bilgileri kaydedildi.');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Modals
  document.getElementById('btn-new-project').addEventListener('click', () => openModal('modal-project'));
  document.getElementById('btn-new-owner').addEventListener('click', () => openModal('modal-owner'));
  document.getElementById('btn-new-inspection').addEventListener('click', () => openModal('modal-inspection'));

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  document.getElementById('form-new-project').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.construct_year = Number(payload.construct_year);
    payload.unit_count = Number(payload.unit_count);
    try {
      const res = await apiFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      state.bootstrap = res.bootstrap;
      populateSelectOptions();
      renderActiveView();
      e.target.reset();
      closeModal('modal-project');
      showToast(`${res.project.code} (${res.project.name}) dosyası oluşturuldu.`);
      openProjectDrawer(res.project.id);
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('form-new-owner').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.project_id = Number(payload.project_id);
    payload.share_num = Number(payload.share_num || 0);
    payload.monthly_aid_tl = Number(payload.monthly_aid_tl || 8500);
    try {
      const res = await apiFetch('/api/owners', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      state.bootstrap = res.bootstrap;
      renderActiveView();
      e.target.reset();
      closeModal('modal-owner');
      showToast(`${res.owner.full_name} hak sahibi olarak eklendi.`);
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('form-new-inspection').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.project_id = Number(payload.project_id);
    try {
      const res = await apiFetch('/api/inspections', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      state.bootstrap = res.bootstrap;
      renderActiveView();
      e.target.reset();
      closeModal('modal-inspection');
      showToast('Yeni saha denetim tutanağı kaydedildi.');
    } catch (err) {
      showToast(err.message);
    }
  });
}

async function init() {
  bindEvents();
  try {
    await refreshBootstrap();
    if (state.bootstrap.projects.length > 0) {
      state.selectedMapProjectId = state.bootstrap.projects[0].id;
      renderMapSidebar();
    }
  } catch (err) {
    showToast(`Veri yükleme hatası: ${err.message}`);
  }
}

init();
