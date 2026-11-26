import {
  DISTRICTS,
  escapeHtml,
  formatTL,
  stageLabel,
  apiFetch,
  showToast,
  RISK_META,
} from './shared.js';
import { renderBelediyePortal } from './portal-belediye.js';
import { renderMuteahhitPortal } from './portal-muteahhit.js';
import { renderMalikPortal } from './portal-malik.js';

const ROLE_TABS = {
  belediye: [
    { id: 'genel', label: 'Genel Bakış', short: 'Özet', icon: '📊' },
    { id: 'harita3b', label: '3B İstanbul Haritası', short: '3B Harita', icon: '🗺️' },
    { id: 'envanter', label: 'Proje Envanteri', short: 'Envanter', icon: '🏢' },
    { id: 'yukleniciler', label: 'YAMBİS & Şantiyeler', short: 'Yüklenici', icon: '🏗️' },
    { id: 'koruma', label: 'Sosyal & Kiracı Kalkanı', short: 'Koruma', icon: '🛡️' },
  ],
  muteahhit: [
    { id: 'ozet', label: 'Yüklenici Karnesi', short: 'Karne', icon: '📋' },
    { id: 'hakedis', label: '4 Dilim Hakediş', short: 'Hakediş', icon: '💰' },
    { id: 'altyapi', label: 'Altyapı & Komşu Riski', short: 'Altyapı', icon: '⚡' },
    { id: 'fizibilite', label: '3 Model Fizibilite', short: 'Fizibilite', icon: '📐' },
  ],
  malik: [
    { id: 'binam', label: 'Binam & Süreç', short: 'Binam', icon: '🏠' },
    { id: 'destek', label: 'Yarısı Bizden & Kira', short: 'Destekler', icon: '🧮' },
    { id: 'kalkan', label: 'Hukuk & Sosyal Kalkan', short: 'Kalkan', icon: '🛡️' },
    { id: 'komsular', label: 'Apartman & Paydaşlar', short: 'Paydaşlar', icon: '👥' },
  ],
};

const state = {
  bootstrap: null,
  activeRole: 'belediye',
  activeTabByRole: {
    belediye: 'genel',
    muteahhit: 'ozet',
    malik: 'binam',
  },
  mobilePreview: false,
  searchQuery: '',
  selectedContractorId: null,
  selectedOwnerId: null,
  selectedMapProjectId: null,
  activeDrawerProjectId: null,
  filters: {
    district: '',
    stage: '',
    risk: '',
    mansard: '',
  },
  inventoryMode: 'table',
};

function renderNavigation() {
  const tabs = ROLE_TABS[state.activeRole] || ROLE_TABS.belediye;
  const activeTab = state.activeTabByRole[state.activeRole];

  document.body.classList.remove('role-belediye', 'role-muteahhit', 'role-malik');
  document.body.classList.add(`role-${state.activeRole}`);

  document.querySelectorAll('.role-btn').forEach((btn) => {
    const isAct = btn.dataset.role === state.activeRole;
    btn.classList.toggle('is-active', isAct);
    btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
  });

  const subNav = document.getElementById('sub-nav-inner');
  subNav.innerHTML = tabs
    .map((t) => {
      const active = t.id === activeTab;
      return `
        <button type="button" role="tab" class="nav-tab ${active ? 'is-active' : ''}"
          aria-selected="${active ? 'true' : 'false'}" data-tab="${t.id}">
          ${escapeHtml(t.label)}
        </button>
      `;
    })
    .join('');

  const mobNav = document.getElementById('mobile-bottom-nav');
  mobNav.innerHTML = tabs
    .map((t) => {
      const active = t.id === activeTab;
      return `
        <button type="button" class="mobile-nav-btn ${active ? 'is-active' : ''}" data-tab="${t.id}">
          <span aria-hidden="true">${t.icon}</span>
          <span>${escapeHtml(t.short)}</span>
        </button>
      `;
    })
    .join('');
}

function populateModalSelects() {
  const stages = state.bootstrap?.stages || [];
  const projects = state.bootstrap?.projects || [];

  const npDistrict = document.getElementById('np-district');
  if (npDistrict) {
    npDistrict.innerHTML = DISTRICTS.map(
      (d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`
    ).join('');
  }

  const drawerStage = document.getElementById('drawer-stage-select');
  if (drawerStage) {
    drawerStage.innerHTML = stages
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`)
      .join('');
  }

  const projectOpts = projects
    .map((p) => `<option value="${p.id}">${escapeHtml(p.code)} — ${escapeHtml(p.name)}</option>`)
    .join('');
  const noProj = document.getElementById('no-project');
  const niProj = document.getElementById('ni-project');
  if (noProj) noProj.innerHTML = projectOpts;
  if (niProj) niProj.innerHTML = projectOpts;
}

function renderActivePortal() {
  if (!state.bootstrap) return;
  renderNavigation();

  const mount = document.getElementById('portal-mount');
  const activeTab = state.activeTabByRole[state.activeRole];
  const ctx = {
    state,
    bootstrap: state.bootstrap,
    activeTab,
    switchRole,
    switchTab,
    openProjectDrawer,
    openModal,
    refreshBootstrap,
    showToast,
    apiFetch,
  };

  if (state.activeRole === 'belediye') {
    renderBelediyePortal(mount, ctx);
  } else if (state.activeRole === 'muteahhit') {
    renderMuteahhitPortal(mount, ctx);
  } else {
    renderMalikPortal(mount, ctx);
  }
}

function switchRole(role) {
  if (!ROLE_TABS[role]) return;
  state.activeRole = role;
  renderActivePortal();
}

function switchTab(tabId) {
  const tabs = ROLE_TABS[state.activeRole] || [];
  if (tabs.some((t) => t.id === tabId)) {
    state.activeTabByRole[state.activeRole] = tabId;
    renderActivePortal();
  }
}

function renderProjectDrawer(detail) {
  const { project, owners, logs } = detail;
  state.activeDrawerProjectId = project.id;

  document.getElementById('drawer-code').textContent = project.code;
  document.getElementById('drawer-title').textContent = project.name;
  document.getElementById('drawer-subtitle').textContent =
    `${project.district} / ${project.mahalle} • Ada ${project.ada} / Parsel ${project.parsel} • ${project.address}`;

  const alertBox = document.getElementById('drawer-guardrail-alert');
  alertBox.hidden = true;
  alertBox.textContent = '';

  const shieldsBox = document.getElementById('drawer-shields-box');
  const shieldAlerts = [];
  const sh = project.shields || {};
  if (sh.mansard_alert) {
    shieldAlerts.push(`<div class="alert-banner alert-warn">${escapeHtml(sh.mansard_alert)}</div>`);
  }
  if (sh.apse_alert) {
    shieldAlerts.push(
      `<div class="alert-banner alert-warn">Arsa Payı Sapma Endeksi %${sh.arse_payi_sapma_max} (&gt;%15): Yargıtay 5. HD yıkım öncesi Arsa Payı Düzeltme Davası riski!</div>`
    );
  }
  if (sh.retiree_social_shield) {
    shieldAlerts.push(
      `<div class="alert-banner alert-info">Emekli / Dar Gelirli Sosyal Kalkan: ${sh.vulnerable_dissenter_count} malik için SPK rayiç denetimi ve Hazine Sükna opsiyonu önerilir.</div>`
    );
  }
  if (sh.karot_abuse_alert) {
    shieldAlerts.push(
      `<div class="alert-banner alert-danger">Kiracı Karot Suistimali Alarmı: Tahliye sonrası yıkılmayan binada yeni abonelik / ${project.days_stalled} gün bekleme (TBK m. 355).</div>`
    );
  }
  (sh.contract_warnings || []).forEach((w) => {
    shieldAlerts.push(`<div class="alert-banner alert-danger">${escapeHtml(w)}</div>`);
  });
  shieldsBox.innerHTML = shieldAlerts.join('');

  const risk = RISK_META[project.risk_level] || { label: project.risk_level, badge: 'badge-neutral' };
  document.getElementById('drawer-tech-grid').innerHTML = `
    <div class="tech-item"><span>Risk &amp; PERA</span><strong>${escapeHtml(risk.label)} (${project.risk_score} / ${escapeHtml(project.pera_grade)})</strong></div>
    <div class="tech-item"><span>Yapım / Beton</span><strong>${project.construct_year} / ${escapeHtml(project.concrete_grade)}</strong></div>
    <div class="tech-item"><span>Zemin / Parsel</span><strong>${escapeHtml(project.soil_class)} / ${project.parcel_area_sqm} m²</strong></div>
    <div class="tech-item"><span>Net Alan Kaybı</span><strong>${project.old_avg_net_sqm} → ${project.new_avg_net_sqm} m² (-%${sh.net_area_loss_pct || 0})</strong></div>
    <div class="tech-item"><span>Toprak Altı Yük</span><strong>%${sh.underground_cost_pct || 0} (İksa/Zemin)</strong></div>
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
  ownersListEl.innerHTML =
    owners.length === 0
      ? '<p class="card-hint">Bu dosya için kayıtlı hak sahibi yok.</p>'
      : owners
          .map((o) => {
            const shareTxt =
              o.role === 'malik'
                ? `${o.share_num}/${o.share_den} Pay (SPK: %${o.spk_value_share_pct})`
                : 'Kiracı';
            return `
              <div class="drawer-owner-row">
                <div>
                  <strong>${escapeHtml(o.full_name)}</strong>
                  <div class="card-hint">${escapeHtml(o.unit_label)} • ${escapeHtml(shareTxt)} • ${escapeHtml(o.support_choice)}</div>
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

  document.getElementById('drawer-construction-pct').value = project.construction_pct;
  document.getElementById('drawer-deadline').value = project.deadline_date || '';
  document.getElementById('drawer-hakedis-stage').value = project.hakedis_stage || 'ruhsat';
  document.getElementById('drawer-trafo-sqm').value = project.trafo_request_sqm || 0;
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

async function refreshBootstrap() {
  state.bootstrap = await apiFetch('/api/bootstrap');
  if (!state.selectedContractorId && state.bootstrap.contractors?.length) {
    state.selectedContractorId = state.bootstrap.contractors[0].id;
  }
  if (!state.selectedOwnerId && state.bootstrap.owners?.length) {
    state.selectedOwnerId = state.bootstrap.owners[0].id;
  }
  if (!state.selectedMapProjectId && state.bootstrap.projects?.length) {
    state.selectedMapProjectId = state.bootstrap.projects[0].id;
  }
  populateModalSelects();
  renderActivePortal();
}

function bindGlobalEvents() {
  document.querySelectorAll('.role-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchRole(btn.dataset.role));
  });

  document.getElementById('sub-nav').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });

  document.getElementById('mobile-bottom-nav').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });

  document.getElementById('btn-mobile-preview').addEventListener('click', (e) => {
    state.mobilePreview = !state.mobilePreview;
    document.body.classList.toggle('is-mobile-preview', state.mobilePreview);
    e.currentTarget.setAttribute('aria-pressed', state.mobilePreview ? 'true' : 'false');
    e.currentTarget.textContent = state.mobilePreview ? 'Masaüstü Görünüm' : 'Mobil Görünüm';
    window.dispatchEvent(new Event('resize'));
  });

  document.getElementById('global-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderActivePortal();
  });

  document.body.addEventListener('click', (e) => {
    const openBtn = e.target.closest('[data-open-project]');
    if (openBtn) {
      openProjectDrawer(Number(openBtn.dataset.openProject));
    }
  });

  // Drawer events
  document.getElementById('btn-close-drawer').addEventListener('click', closeProjectDrawer);
  document.getElementById('drawer-backdrop').addEventListener('click', closeProjectDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.activeDrawerProjectId) closeProjectDrawer();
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
      renderActivePortal();
      showToast(`Süreç aşaması güncellendi: ${stageLabel(state.bootstrap.stages, nextStage)}`);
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
        renderActivePortal();
        showToast('Altyapı ve tahliye güvenlik kontrolü kaydedildi.');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  document.getElementById('drawer-owners-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-drawer-owner]');
    if (!btn) return;
    try {
      const res = await apiFetch(`/api/owners/${btn.dataset.drawerOwner}`, {
        method: 'PATCH',
        body: JSON.stringify({ consensus_status: btn.dataset.status }),
      });
      state.bootstrap = res.bootstrap;
      renderProjectDrawer(res.projectDetail);
      renderActivePortal();
      showToast(`Uzlaşma güncellendi (%${res.projectDetail.project.consensus_pct}).`);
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
          hakedis_stage: document.getElementById('drawer-hakedis-stage').value,
          trafo_request_sqm: Number(document.getElementById('drawer-trafo-sqm').value || 0),
          contractor: document.getElementById('drawer-contractor').value,
          notes: document.getElementById('drawer-notes').value,
        }),
      });
      state.bootstrap = res.bootstrap;
      renderProjectDrawer(res);
      renderActivePortal();
      showToast('Proje detayları ve hakediş bilgisi kaydedildi.');
    } catch (err) {
      showToast(err.message);
    }
  });

  // Modals
  document.getElementById('btn-new-project').addEventListener('click', () => openModal('modal-project'));
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  document.getElementById('form-new-project').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.construct_year = Number(payload.construct_year);
    payload.unit_count = Number(payload.unit_count);
    payload.new_floors = Number(payload.new_floors || 6);
    try {
      const res = await apiFetch('/api/projects', { method: 'POST', body: JSON.stringify(payload) });
      state.bootstrap = res.bootstrap;
      populateModalSelects();
      renderActivePortal();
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
    try {
      const res = await apiFetch('/api/owners', { method: 'POST', body: JSON.stringify(payload) });
      state.bootstrap = res.bootstrap;
      renderActivePortal();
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
      const res = await apiFetch('/api/inspections', { method: 'POST', body: JSON.stringify(payload) });
      state.bootstrap = res.bootstrap;
      renderActivePortal();
      e.target.reset();
      closeModal('modal-inspection');
      showToast('Yeni saha tutanağı kaydedildi.');
    } catch (err) {
      showToast(err.message);
    }
  });
}

async function init() {
  bindGlobalEvents();
  try {
    await refreshBootstrap();
  } catch (err) {
    showToast(`Veri yükleme hatası: ${err.message}`);
  }
}

init();
