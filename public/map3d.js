import {
  DISTRICTS,
  RISK_META,
  STAGE_COLOR,
  escapeHtml,
  stageShort,
} from './shared.js';

const COLOR_MODES = [
  { id: 'risk', label: 'Deprem Riski' },
  { id: 'stage', label: 'Süreç Aşaması' },
  { id: 'consensus', label: '%50+1 Uzlaşma' },
  { id: 'shields', label: 'Hukuki & Şantiye Alarmı' },
];

const DISTRICT_COORDS = {
  Tümü: { lng: 28.96, lat: 40.992, zoom: 1.05, mapZoom: 11.2 },
  Kadıköy: { lng: 29.072, lat: 40.968, zoom: 1.65, mapZoom: 13.0 },
  Bakırköy: { lng: 28.873, lat: 40.982, zoom: 1.75, mapZoom: 13.1 },
  Bahçelievler: { lng: 28.852, lat: 41.000, zoom: 1.75, mapZoom: 13.1 },
  Avcılar: { lng: 28.723, lat: 40.978, zoom: 1.75, mapZoom: 13.0 },
  Fatih: { lng: 28.950, lat: 41.009, zoom: 1.80, mapZoom: 13.2 },
  Beşiktaş: { lng: 29.005, lat: 41.051, zoom: 1.80, mapZoom: 13.2 },
  Üsküdar: { lng: 29.039, lat: 41.009, zoom: 1.75, mapZoom: 13.1 },
  Maltepe: { lng: 29.150, lat: 40.926, zoom: 1.70, mapZoom: 13.0 },
  Zeytinburnu: { lng: 28.902, lat: 40.994, zoom: 1.80, mapZoom: 13.2 },
};

// Istanbul geographic polygons in [lng, lat] for accurate 3D Isometric map backdrop
const EUROPE_COAST_POLY = [
  [28.60, 41.15],
  [29.12, 41.15],
  [29.07, 41.12],
  [29.055, 41.085],
  [29.042, 41.066],
  [29.026, 41.047],
  [29.004, 41.041],
  [28.985, 41.025],
  [28.977, 41.021],
  [28.960, 41.028],
  [28.947, 41.046],
  [28.939, 41.042],
  [28.946, 41.026],
  [28.972, 41.018],
  [28.985, 41.014],
  [28.976, 41.003],
  [28.948, 40.999],
  [28.912, 40.986],
  [28.882, 40.973],
  [28.835, 40.962],
  [28.786, 40.968],
  [28.765, 40.982],
  [28.752, 40.975],
  [28.716, 40.972],
  [28.668, 40.965],
  [28.60, 40.960],
];

const ANATOLIA_COAST_POLY = [
  [29.068, 41.15],
  [29.26, 41.15],
  [29.26, 40.86],
  [29.185, 40.892],
  [29.138, 40.921],
  [29.095, 40.951],
  [29.062, 40.962],
  [29.038, 40.968],
  [29.024, 40.981],
  [29.015, 40.999],
  [29.013, 41.025],
  [29.033, 41.038],
  [29.054, 41.055],
  [29.065, 41.084],
  [29.076, 41.115],
];

const PRINCES_ISLANDS = [
  [
    [29.056, 40.880],
    [29.068, 40.882],
    [29.071, 40.873],
    [29.059, 40.871],
  ],
  [
    [29.110, 40.865],
    [29.132, 40.867],
    [29.136, 40.851],
    [29.115, 40.848],
  ],
];

const E5_AXIS = [
  [28.66, 40.992],
  [28.724, 40.982],
  [28.795, 40.994],
  [28.862, 40.997],
  [28.912, 41.015],
  [28.943, 41.036],
  [28.994, 41.065],
  [29.035, 41.045],
  [29.054, 41.018],
  [29.082, 40.984],
  [29.152, 40.935],
  [29.21, 40.90],
];

const TEM_AXIS = [
  [28.68, 41.055],
  [28.815, 41.064],
  [28.920, 41.079],
  [28.995, 41.086],
  [29.062, 41.091],
  [29.102, 41.075],
  [29.126, 40.998],
  [29.19, 40.955],
];

const MARMARAY_LINK = [
  [28.952, 41.004],
  [28.982, 41.009],
  [29.015, 41.011],
  [29.030, 40.995],
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hexToRgb(hex) {
  const clean = String(hex || '#2563eb').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function shadeColor(hex, factor, alpha = 1) {
  const { r, g, b } = hexToRgb(hex);
  const scale = (c) => {
    if (factor < 0) return clamp(Math.round(c * (1 + factor)), 0, 255);
    return clamp(Math.round(c + (255 - c) * factor), 0, 255);
  };
  return `rgba(${scale(r)}, ${scale(g)}, ${scale(b)}, ${alpha})`;
}

function hasCriticalShield(project) {
  const sh = project.shields || {};
  return Boolean(
    sh.karot_abuse_alert ||
    sh.ghost_site_level === 'kritik' ||
    sh.contractor_overload ||
    (Array.isArray(sh.contract_warnings) && sh.contract_warnings.length > 0)
  );
}

function hasWarningShield(project) {
  const sh = project.shields || {};
  return Boolean(
    sh.mansard_alert ||
    project.mansard_status === 'IPTAL_RISKI' ||
    sh.apse_alert ||
    sh.ghost_site_level === 'uyari'
  );
}

function getProjectColorInfo(project, colorMode, stages) {
  if (colorMode === 'stage') {
    const color = STAGE_COLOR[project.stage] || '#475569';
    return { color, label: stageShort(stages, project.stage) };
  }

  if (colorMode === 'consensus') {
    const pct = Number(project.consensus_pct || 0);
    if (pct >= 75) return { color: '#059669', label: `%${pct} Yüksek Uzlaşma` };
    if (project.salt_cogunluk_ok || pct > 50) return { color: '#0284c7', label: `%${pct} (50+1 Tamam)` };
    if (pct >= 30) return { color: '#f59e0b', label: `%${pct} Görüşme` };
    return { color: '#dc2626', label: `%${pct} Kritik Eksik` };
  }

  if (colorMode === 'shields') {
    if (hasCriticalShield(project)) return { color: '#dc2626', label: 'Kritik Hukuk / Şantiye Alarmı' };
    if (hasWarningShield(project)) return { color: '#f59e0b', label: 'Mansard / APSE Uyarısı' };
    if (project.shields?.retiree_social_shield) return { color: '#2563eb', label: 'Sosyal Kalkan Aktif' };
    return { color: '#059669', label: 'Alarm Yok' };
  }

  const meta = RISK_META[project.risk_level] || { color: '#64748b', label: project.risk_level || 'Risk' };
  return { color: meta.color, label: meta.label };
}

function getLegendItems(colorMode) {
  if (colorMode === 'stage') {
    return [
      { color: '#64748b', label: 'Başvuru' },
      { color: '#f59e0b', label: 'Risk Tespiti' },
      { color: '#2563eb', label: '50+1 Uzlaşma' },
      { color: '#9333ea', label: 'Tahliye / Yıkım' },
      { color: '#0284c7', label: 'Ruhsat / İnşaat' },
      { color: '#059669', label: 'İskân & Teslim' },
    ];
  }
  if (colorMode === 'consensus') {
    return [
      { color: '#059669', label: '%75+ Güçlü Uzlaşma' },
      { color: '#0284c7', label: '%50+1 Salt Çoğunluk' },
      { color: '#f59e0b', label: '%30–50 Görüşme' },
      { color: '#dc2626', label: '<%30 Kritik' },
    ];
  }
  if (colorMode === 'shields') {
    return [
      { color: '#dc2626', label: 'Kritik (Karot / Hayalet / Yüklenici)' },
      { color: '#f59e0b', label: 'Mansard / APSE >%15 Uyarısı' },
      { color: '#2563eb', label: 'Emekli Sosyal Kalkan' },
      { color: '#059669', label: 'Temiz' },
    ];
  }
  return [
    { color: '#dc2626', label: 'Çok Yüksek Risk' },
    { color: '#ea580c', label: 'Yüksek Risk' },
    { color: '#2563eb', label: 'Orta Risk' },
    { color: '#059669', label: 'Düşük / Yeni' },
  ];
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function makeFootprintCoords(lng, lat, halfMetersX, halfMetersY) {
  const latDeg = halfMetersY / 111320;
  const lngDeg = halfMetersX / (111320 * Math.cos((lat * Math.PI) / 180));
  return [[
    [lng - lngDeg, lat - latDeg],
    [lng + lngDeg, lat - latDeg],
    [lng + lngDeg, lat + latDeg],
    [lng - lngDeg, lat + latDeg],
    [lng - lngDeg, lat - latDeg],
  ]];
}

function buildMapLibreGeoJSON(projects, { colorMode, massingMode, selectedProjectId, selectedDistrict, stages }) {
  const baseFeatures = [];
  const bodyFeatures = [];
  const setbackFeatures = [];
  const mansardFeatures = [];
  const labelFeatures = [];

  for (const p of projects) {
    const lng = Number(p.lng);
    const lat = Number(p.lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

    const isSelected = p.id === selectedProjectId;
    const isDimmed = selectedDistrict !== 'Tümü' && p.district !== selectedDistrict;
    const { color } = getProjectColorInfo(p, colorMode, stages);

    const floors = massingMode === 'new'
      ? Math.max(1, Number(p.new_floors || 7))
      : Math.max(1, Number(p.old_floors || 5));

    const area = Math.max(250, Number(p.parcel_area_sqm || 650));
    const halfMeters = clamp(Math.sqrt(area) * 2.8, 70, 145);
    const visualScale = 8; // Makes 3.1m floors clearly legible in city-wide 3D view
    const floorH = 3.1 * visualScale;

    const hasSetback = massingMode === 'new' && Boolean(p.has_setback_floor) && floors > 2;
    const mainFloors = hasSetback ? floors - 1 : floors;
    const bodyHeight = mainFloors * floorH;
    const setbackHeight = hasSetback ? bodyHeight + floorH : bodyHeight;

    baseFeatures.push({
      type: 'Feature',
      properties: {
        id: p.id,
        selected: isSelected ? 1 : 0,
        dimmed: isDimmed ? 1 : 0,
        color: isSelected ? '#1d4ed8' : '#64748b',
        base_height: 0,
        height: isSelected ? 14 : 5,
      },
      geometry: {
        type: 'Polygon',
        coordinates: makeFootprintCoords(lng, lat, halfMeters * (isSelected ? 1.38 : 1.12), halfMeters * (isSelected ? 1.38 : 1.12)),
      },
    });

    bodyFeatures.push({
      type: 'Feature',
      properties: {
        id: p.id,
        code: p.code,
        color: isDimmed ? '#94a3b8' : color,
        base_height: 0,
        height: bodyHeight,
        selected: isSelected ? 1 : 0,
      },
      geometry: {
        type: 'Polygon',
        coordinates: makeFootprintCoords(lng, lat, halfMeters, halfMeters * 0.84),
      },
    });

    if (hasSetback) {
      setbackFeatures.push({
        type: 'Feature',
        properties: {
          id: p.id,
          color: isDimmed ? '#cbd5e1' : color,
          base_height: bodyHeight,
          height: setbackHeight,
        },
        geometry: {
          type: 'Polygon',
          coordinates: makeFootprintCoords(lng, lat, halfMeters * 0.78, halfMeters * 0.65),
        },
      });
    }

    if (massingMode === 'new' && p.mansard_status && p.mansard_status !== 'YOK') {
      const mansardColor = p.mansard_status === 'IPTAL_RISKI' ? '#f59e0b' : '#0d9488';
      const cap1Base = setbackHeight;
      const cap1Top = cap1Base + floorH * 0.55;
      const cap2Top = cap1Base + floorH * 1.1;

      mansardFeatures.push({
        type: 'Feature',
        properties: {
          id: p.id,
          color: isDimmed ? '#cbd5e1' : mansardColor,
          base_height: cap1Base,
          height: cap1Top,
        },
        geometry: {
          type: 'Polygon',
          coordinates: makeFootprintCoords(lng, lat, halfMeters * 0.72, halfMeters * 0.60),
        },
      });
      mansardFeatures.push({
        type: 'Feature',
        properties: {
          id: p.id,
          color: isDimmed ? '#cbd5e1' : mansardColor,
          base_height: cap1Top,
          height: cap2Top,
        },
        geometry: {
          type: 'Polygon',
          coordinates: makeFootprintCoords(lng, lat, halfMeters * 0.48, halfMeters * 0.40),
        },
      });
    }

    labelFeatures.push({
      type: 'Feature',
      properties: {
        id: p.id,
        label: `${p.code} • ${floors} Kat`,
        selected: isSelected ? 1 : 0,
      },
      geometry: {
        type: 'Point',
        coordinates: [lng, lat],
      },
    });
  }

  return {
    base: { type: 'FeatureCollection', features: baseFeatures },
    body: { type: 'FeatureCollection', features: bodyFeatures },
    setback: { type: 'FeatureCollection', features: setbackFeatures },
    mansard: { type: 'FeatureCollection', features: mansardFeatures },
    labels: { type: 'FeatureCollection', features: labelFeatures },
  };
}

export function mountIstanbul3DMap(containerEl, options = {}) {
  if (!containerEl) {
    return {
      updateProjects() {},
      setSelectedProject() {},
      destroy() {},
    };
  }

  const state = {
    projects: Array.isArray(options.projects) ? options.projects : [],
    selectedProjectId: options.selectedProjectId ?? null,
    stages: Array.isArray(options.stages) ? options.stages : [],
    onSelectProject: typeof options.onSelectProject === 'function' ? options.onSelectProject : () => {},
    colorMode: 'risk',
    massingMode: 'new', // 'old' | 'new'
    engineMode: typeof window !== 'undefined' && window.maplibregl ? 'maplibre' : 'iso',
    selectedDistrict: 'Tümü',
    // Isometric camera
    yaw: -0.32, // ~ -18 deg
    pitchDeg: 58,
    zoom: 1.05,
    panX: 0,
    panY: 0,
    focusLng: DISTRICT_COORDS.Tümü.lng,
    focusLat: DISTRICT_COORDS.Tümü.lat,
    hoveredProjectId: null,
    hitRegions: [],
    maplibreMap: null,
    maplibreReady: false,
    maplibreTimer: null,
    destroyed: false,
  };

  containerEl.innerHTML = `
    <div class="map3d-toolbar">
      <select class="form-select js-map3d-colormode" aria-label="3B Harita renklendirme modu" style="width:auto;min-width:195px;flex:1 1 195px;max-width:260px;">
        ${COLOR_MODES.map((m) => `<option value="${m.id}">${escapeHtml(m.label)}</option>`).join('')}
      </select>
      <button type="button" class="btn btn-outline btn-sm js-map3d-massing" aria-pressed="true" title="Mevcut Riskli Kütle ile Yeni Proje + Mansard Çatı arasında geçiş yap">
        Yeni Proje + Mansard Çatı
      </button>
      <button type="button" class="btn btn-outline btn-sm js-map3d-engine" aria-pressed="false" title="3B Kütle İzometrik ile MapLibre 3D İstanbul motoru arasında geçiş yap">
        3B Kütle İzometrik
      </button>
      <div style="display:inline-flex;gap:4px;align-items:center;margin-left:auto;">
        <button type="button" class="btn btn-outline btn-sm js-map3d-pitch">Bakış Eğimi</button>
        <button type="button" class="btn btn-outline btn-sm js-map3d-rotate">Döndür</button>
        <button type="button" class="btn btn-outline btn-sm js-map3d-zoom-in" aria-label="Haritayı yakınlaştır">+</button>
        <button type="button" class="btn btn-outline btn-sm js-map3d-zoom-out" aria-label="Haritayı uzaklaştır">−</button>
      </div>
    </div>

    <div class="map3d-stage" aria-label="İstanbul 3B Kentsel Dönüşüm Haritası">
      <div class="js-map3d-maplibre" style="position:absolute;inset:0;width:100%;height:100%;display:none;"></div>
      <canvas class="map3d-canvas js-map3d-canvas"></canvas>
      <div class="js-map3d-status" style="position:absolute;top:10px;left:10px;pointer-events:none;display:flex;gap:6px;flex-wrap:wrap;z-index:4;"></div>
      <div class="js-map3d-tooltip" style="position:absolute;display:none;pointer-events:none;z-index:5;background:rgba(15,23,42,0.92);color:#fff;padding:7px 10px;border-radius:8px;font-size:0.76rem;line-height:1.35;box-shadow:0 6px 18px rgba(15,23,42,0.28);max-width:250px;"></div>
    </div>

    <div class="map3d-hud" role="group" aria-label="İlçe hızlı odak">
      ${['Tümü', ...DISTRICTS]
        .map(
          (d) => `
            <button type="button" class="district-chip ${d === 'Tümü' ? 'is-active' : ''}" data-district="${escapeHtml(d)}" aria-pressed="${d === 'Tümü' ? 'true' : 'false'}">
              ${escapeHtml(d)}
            </button>
          `
        )
        .join('')}
    </div>

    <div class="js-map3d-legend" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin-top:10px;padding:8px 12px;border-radius:8px;background:var(--surface-alt);border:1px solid var(--border-light);font-size:0.78rem;color:var(--text);"></div>
  `;

  const colorSelectEl = containerEl.querySelector('.js-map3d-colormode');
  const massingBtn = containerEl.querySelector('.js-map3d-massing');
  const engineBtn = containerEl.querySelector('.js-map3d-engine');
  const pitchBtn = containerEl.querySelector('.js-map3d-pitch');
  const rotateBtn = containerEl.querySelector('.js-map3d-rotate');
  const zoomInBtn = containerEl.querySelector('.js-map3d-zoom-in');
  const zoomOutBtn = containerEl.querySelector('.js-map3d-zoom-out');
  const stageEl = containerEl.querySelector('.map3d-stage');
  const maplibreEl = containerEl.querySelector('.js-map3d-maplibre');
  const canvasEl = containerEl.querySelector('.js-map3d-canvas');
  const statusEl = containerEl.querySelector('.js-map3d-status');
  const tooltipEl = containerEl.querySelector('.js-map3d-tooltip');
  const hudEl = containerEl.querySelector('.map3d-hud');
  const legendEl = containerEl.querySelector('.js-map3d-legend');

  const ctx = canvasEl.getContext('2d');

  // Create diagonal stripe pattern for IPTAL_RISKI mansard roofs
  const stripeCanvas = document.createElement('canvas');
  stripeCanvas.width = 10;
  stripeCanvas.height = 10;
  const sctx = stripeCanvas.getContext('2d');
  if (sctx) {
    sctx.fillStyle = '#f59e0b';
    sctx.fillRect(0, 0, 10, 10);
    sctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
    sctx.lineWidth = 2.2;
    sctx.beginPath();
    sctx.moveTo(-2, 10);
    sctx.lineTo(10, -2);
    sctx.moveTo(0, 12);
    sctx.lineTo(12, 0);
    sctx.stroke();
  }
  const amberStripePattern = ctx ? ctx.createPattern(stripeCanvas, 'repeat') : null;

  function syncToolbarAndLegend() {
    colorSelectEl.value = state.colorMode;

    const isNewMassing = state.massingMode === 'new';
    massingBtn.textContent = isNewMassing ? 'Yeni Proje + Mansard Çatı' : 'Mevcut Riskli Kütle';
    massingBtn.setAttribute('aria-pressed', isNewMassing ? 'true' : 'false');
    massingBtn.className = `btn btn-sm js-map3d-massing ${isNewMassing ? 'btn-primary' : 'btn-outline'}`;

    const isMapLibre = state.engineMode === 'maplibre';
    engineBtn.textContent = isMapLibre ? 'MapLibre 3D İstanbul' : '3B Kütle İzometrik';
    engineBtn.setAttribute('aria-pressed', isMapLibre ? 'true' : 'false');

    hudEl.querySelectorAll('.district-chip').forEach((chip) => {
      const act = chip.dataset.district === state.selectedDistrict;
      chip.classList.toggle('is-active', act);
      chip.setAttribute('aria-pressed', act ? 'true' : 'false');
    });

    const visibleCount = state.selectedDistrict === 'Tümü'
      ? state.projects.length
      : state.projects.filter((p) => p.district === state.selectedDistrict).length;

    statusEl.innerHTML = `
      <span class="meta-pill" style="background:rgba(255,255,255,0.9);backdrop-filter:blur(4px);">
        ${isMapLibre ? 'MapLibre 3D İstanbul' : '3B İzometrik Kütle'} • ${visibleCount} Parsel
      </span>
      <span class="meta-pill" style="background:rgba(255,255,255,0.9);">
        Eğim ${Math.round(state.pitchDeg)}° • ${isNewMassing ? 'Yeni Kütle + Mansard' : 'Mevcut Kütle'}
      </span>
    `;

    const items = getLegendItems(state.colorMode);
    const itemsHtml = items
      .map(
        (it) => `
          <span style="display:inline-flex;align-items:center;gap:5px;">
            <span style="width:11px;height:11px;border-radius:3px;background:${it.color};display:inline-block;"></span>
            <span>${escapeHtml(it.label)}</span>
          </span>
        `
      )
      .join('');

    const mansardLegend = `
      <span style="margin-left:auto;display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap;padding-left:10px;border-left:1px solid var(--border);">
        <span style="display:inline-flex;align-items:center;gap:5px;font-weight:600;color:#9a3412;">
          <span style="width:13px;height:11px;border-radius:2px;background:repeating-linear-gradient(135deg,#f59e0b,#f59e0b 3px,#92400e 3px,#92400e 5px);display:inline-block;"></span>
          <span>Mansard 2026 İptal Riski</span>
        </span>
        <span style="display:inline-flex;align-items:center;gap:5px;font-weight:600;color:#0f766e;">
          <span style="width:13px;height:11px;border-radius:2px;background:#0d9488;display:inline-block;"></span>
          <span>Kazanılmış Hak</span>
        </span>
      </span>
    `;
    legendEl.innerHTML = itemsHtml + mansardLegend;
  }

  function worldCoordsFromLngLat(lng, lat) {
    const cosLat = Math.cos((40.992 * Math.PI) / 180);
    const worldScale = 1950;
    const mx = (lng - state.focusLng) * cosLat * worldScale;
    const my = -(lat - state.focusLat) * worldScale;
    return { mx, my };
  }

  function projectIsoPoint(mx, my, z, centerX, centerY) {
    const cosY = Math.cos(state.yaw);
    const sinY = Math.sin(state.yaw);
    const rx = mx * cosY - my * sinY;
    const ry = mx * sinY + my * cosY;

    const pitchRad = (state.pitchDeg * Math.PI) / 180;
    const cosP = Math.cos(pitchRad);
    const sinP = Math.sin(pitchRad);

    const sx = centerX + state.panX + rx * state.zoom;
    const sy = centerY + state.panY + ry * cosP * state.zoom - z * sinP * state.zoom;
    return { sx, sy, rx, ry };
  }

  function projectLngLat(lng, lat, z, centerX, centerY) {
    const { mx, my } = worldCoordsFromLngLat(lng, lat);
    return projectIsoPoint(mx, my, z, centerX, centerY);
  }

  function drawGeoPolygon(polyLngLat, centerX, centerY, fillStyle, strokeStyle, lineWidth = 1) {
    if (!ctx || polyLngLat.length < 3) return;
    ctx.beginPath();
    polyLngLat.forEach(([lng, lat], idx) => {
      const pt = projectLngLat(lng, lat, 0, centerX, centerY);
      if (idx === 0) ctx.moveTo(pt.sx, pt.sy);
      else ctx.lineTo(pt.sx, pt.sy);
    });
    ctx.closePath();
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawGeoLine(lineLngLat, centerX, centerY, strokeStyle, lineWidth = 1.5, dash = []) {
    if (!ctx || lineLngLat.length < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(dash);
    lineLngLat.forEach(([lng, lat], idx) => {
      const pt = projectLngLat(lng, lat, 0, centerX, centerY);
      if (idx === 0) ctx.moveTo(pt.sx, pt.sy);
      else ctx.lineTo(pt.sx, pt.sy);
    });
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    ctx.restore();
  }

  function drawQuad(pts, fill, stroke, lineWidth = 1) {
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.sx, pt.sy);
      else ctx.lineTo(pt.sx, pt.sy);
    });
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawExtrudedBox({
    cx,
    cy,
    halfW,
    halfD,
    z0,
    z1,
    centerX,
    centerY,
    baseHex,
    alpha = 1,
    floors = 1,
    drawSlabs = true,
  }) {
    const corners = [
      [-halfW, -halfD],
      [halfW, -halfD],
      [halfW, halfD],
      [-halfW, halfD],
    ];

    const bottom = corners.map(([dx, dy]) => projectIsoPoint(cx + dx, cy + dy, z0, centerX, centerY));
    const top = corners.map(([dx, dy]) => projectIsoPoint(cx + dx, cy + dy, z1, centerX, centerY));

    // Find frontmost corner (highest rotated ry) to determine the 2 visible vertical faces
    let frontIdx = 0;
    for (let i = 1; i < 4; i++) {
      if (bottom[i].ry > bottom[frontIdx].ry) frontIdx = i;
    }
    const prevIdx = (frontIdx + 3) % 4;
    const nextIdx = (frontIdx + 1) % 4;

    const faceA = [bottom[prevIdx], bottom[frontIdx], top[frontIdx], top[prevIdx]];
    const faceB = [bottom[frontIdx], bottom[nextIdx], top[nextIdx], top[frontIdx]];

    // Determine left vs right lighting based on screen X of midpoints
    const midAX = (bottom[prevIdx].sx + bottom[frontIdx].sx) * 0.5;
    const midBX = (bottom[frontIdx].sx + bottom[nextIdx].sx) * 0.5;
    const shadeA = midAX <= midBX ? -0.14 : -0.32;
    const shadeB = midBX < midAX ? -0.14 : -0.32;
    const stroke = shadeColor(baseHex, -0.48, alpha);

    drawQuad(faceA, shadeColor(baseHex, shadeA, alpha), stroke, 1);
    drawQuad(faceB, shadeColor(baseHex, shadeB, alpha), stroke, 1);

    // Individual floor slabs on the two visible faces
    if (drawSlabs && floors > 1) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.32 * alpha})`;
      ctx.lineWidth = 0.9;
      for (let f = 1; f < floors; f++) {
        const t = f / floors;
        const pPrev = {
          sx: bottom[prevIdx].sx + (top[prevIdx].sx - bottom[prevIdx].sx) * t,
          sy: bottom[prevIdx].sy + (top[prevIdx].sy - bottom[prevIdx].sy) * t,
        };
        const pFront = {
          sx: bottom[frontIdx].sx + (top[frontIdx].sx - bottom[frontIdx].sx) * t,
          sy: bottom[frontIdx].sy + (top[frontIdx].sy - bottom[frontIdx].sy) * t,
        };
        const pNext = {
          sx: bottom[nextIdx].sx + (top[nextIdx].sx - bottom[nextIdx].sx) * t,
          sy: bottom[nextIdx].sy + (top[nextIdx].sy - bottom[nextIdx].sy) * t,
        };
        ctx.beginPath();
        ctx.moveTo(pPrev.sx, pPrev.sy);
        ctx.lineTo(pFront.sx, pFront.sy);
        ctx.lineTo(pNext.sx, pNext.sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Top roof slab
    drawQuad(top, shadeColor(baseHex, 0.22, alpha), stroke, 1);

    return {
      poly: [
        top[0], top[1], top[2], top[3],
        bottom[prevIdx], bottom[frontIdx], bottom[nextIdx],
      ],
      topCenter: {
        sx: (top[0].sx + top[2].sx) * 0.5,
        sy: (top[0].sy + top[2].sy) * 0.5,
      },
      bottom,
      top,
    };
  }

  function drawMansardRoofPrism({
    cx,
    cy,
    halfW,
    halfD,
    z0,
    z1,
    centerX,
    centerY,
    status,
    alpha = 1,
  }) {
    const botCorners = [
      [-halfW * 0.96, -halfD * 0.96],
      [halfW * 0.96, -halfD * 0.96],
      [halfW * 0.96, halfD * 0.96],
      [-halfW * 0.96, halfD * 0.96],
    ];
    const topCorners = [
      [-halfW * 0.50, -halfD * 0.50],
      [halfW * 0.50, -halfD * 0.50],
      [halfW * 0.50, halfD * 0.50],
      [-halfW * 0.50, halfD * 0.50],
    ];

    const bot = botCorners.map(([dx, dy]) => projectIsoPoint(cx + dx, cy + dy, z0, centerX, centerY));
    const top = topCorners.map(([dx, dy]) => projectIsoPoint(cx + dx, cy + dy, z1, centerX, centerY));

    const isRisk = status === 'IPTAL_RISKI';
    const baseHex = isRisk ? '#f59e0b' : '#0d9488';
    const stroke = isRisk ? `rgba(120, 53, 15, ${alpha})` : `rgba(15, 118, 110, ${alpha})`;

    // Sort the 4 sloped faces by midpoint depth (back-to-front) so sloped roof always renders cleanly
    const faces = [0, 1, 2, 3].map((i) => {
      const ni = (i + 1) % 4;
      const depth = (bot[i].ry + bot[ni].ry + top[i].ry + top[ni].ry) * 0.25;
      const midX = (bot[i].sx + bot[ni].sx) * 0.5;
      return {
        pts: [bot[i], bot[ni], top[ni], top[i]],
        depth,
        midX,
      };
    });
    faces.sort((a, b) => a.depth - b.depth);

    for (const f of faces) {
      if (isRisk && amberStripePattern) {
        ctx.save();
        ctx.globalAlpha = alpha;
        drawQuad(f.pts, amberStripePattern, stroke, 1.1);
        ctx.restore();
      } else {
        const shade = f.midX < centerX ? 0.02 : -0.18;
        drawQuad(f.pts, shadeColor(baseHex, shade, alpha), stroke, 1.1);
      }
    }

    drawQuad(top, shadeColor(baseHex, 0.26, alpha), stroke, 1.1);
    return {
      topCenter: {
        sx: (top[0].sx + top[2].sx) * 0.5,
        sy: (top[0].sy + top[2].sy) * 0.5,
      },
    };
  }

  function renderIsometric3D() {
    if (state.destroyed || state.engineMode !== 'iso') return;

    const rect = stageEl.getBoundingClientRect();
    const width = Math.max(300, Math.round(rect.width || 720));
    const height = Math.max(260, Math.round(rect.height || 460));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvasEl.width !== Math.round(width * dpr) || canvasEl.height !== Math.round(height * dpr)) {
      canvasEl.width = Math.round(width * dpr);
      canvasEl.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Maritime Backdrop (Marmara Sea + Bosphorus Strait)
    const seaGrad = ctx.createLinearGradient(0, 0, 0, height);
    seaGrad.addColorStop(0, '#c6dff2');
    seaGrad.addColorStop(1, '#a9cde8');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, width, height);

    const centerX = width * 0.5;
    const centerY = height * 0.55;

    // Subtle coordinate grid over Marmara
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1;
    for (let lng = 28.65; lng <= 29.25; lng += 0.08) {
      drawGeoLine([[lng, 40.84], [lng, 41.15]], centerX, centerY, 'rgba(255,255,255,0.22)', 0.8);
    }
    for (let lat = 40.86; lat <= 41.14; lat += 0.05) {
      drawGeoLine([[28.60, lat], [29.25, lat]], centerX, centerY, 'rgba(255,255,255,0.22)', 0.8);
    }
    ctx.restore();

    // 2. European & Anatolian Landmasses + Princes' Islands
    drawGeoPolygon(EUROPE_COAST_POLY, centerX, centerY, '#f3f5f8', '#7da2c2', 1.5);
    drawGeoPolygon(ANATOLIA_COAST_POLY, centerX, centerY, '#eff3f7', '#7da2c2', 1.5);
    PRINCES_ISLANDS.forEach((isl) => {
      drawGeoPolygon(isl, centerX, centerY, '#e7edf3', '#8caac4', 1);
    });

    // 3. Arterial Axes (E-5, TEM, Marmaray)
    drawGeoLine(TEM_AXIS, centerX, centerY, 'rgba(148, 163, 184, 0.72)', 2.0, [6, 4]);
    drawGeoLine(E5_AXIS, centerX, centerY, 'rgba(217, 119, 6, 0.55)', 2.4);
    drawGeoLine(MARMARAY_LINK, centerX, centerY, 'rgba(37, 99, 235, 0.5)', 1.5, [4, 4]);

    // Water & Axis Annotations
    ctx.save();
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    const seaLbl = projectLngLat(28.86, 40.915, 0, centerX, centerY);
    ctx.fillStyle = 'rgba(15, 41, 66, 0.55)';
    ctx.fillText('MARMARA DENİZİ', seaLbl.sx, seaLbl.sy);

    const bospLbl = projectLngLat(29.044, 41.064, 0, centerX, centerY);
    ctx.fillText('İSTANBUL BOĞAZI', bospLbl.sx, bospLbl.sy);

    const halicLbl = projectLngLat(28.953, 41.031, 0, centerX, centerY);
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('Haliç', halicLbl.sx, halicLbl.sy);

    const e5Lbl = projectLngLat(28.815, 40.996, 0, centerX, centerY);
    ctx.fillStyle = 'rgba(180, 83, 9, 0.75)';
    ctx.fillText('E-5 (D-100)', e5Lbl.sx, e5Lbl.sy - 6);
    ctx.restore();

    // 4. District Labels projected by actual lat/lng
    ctx.save();
    ctx.textAlign = 'center';
    for (const d of DISTRICTS) {
      const dc = DISTRICT_COORDS[d];
      if (!dc) continue;
      const pt = projectLngLat(dc.lng, dc.lat, 0, centerX, centerY);
      const isActiveDist = state.selectedDistrict === d;
      ctx.font = isActiveDist
        ? '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
        : '600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = isActiveDist ? '#0f2942' : 'rgba(51, 65, 85, 0.75)';
      ctx.fillText(d, pt.sx, pt.sy + 26);
    }
    ctx.restore();

    // 5. Sort projects back-to-front by rotated depth `ry`
    const sorted = state.projects
      .filter((p) => Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat)))
      .map((p) => {
        const { mx, my } = worldCoordsFromLngLat(Number(p.lng), Number(p.lat));
        const basePt = projectIsoPoint(mx, my, 0, centerX, centerY);
        return { project: p, mx, my, ry: basePt.ry };
      })
      .sort((a, b) => a.ry - b.ry);

    state.hitRegions = [];
    const badgeQueue = [];

    for (const item of sorted) {
      const p = item.project;
      const isSelected = p.id === state.selectedProjectId;
      const isHovered = p.id === state.hoveredProjectId;
      const isDimmed = state.selectedDistrict !== 'Tümü' && p.district !== state.selectedDistrict;
      const alpha = isDimmed && !isSelected && !isHovered ? 0.36 : 1;

      const { color } = getProjectColorInfo(p, state.colorMode, state.stages);
      const floors = state.massingMode === 'new'
        ? Math.max(1, Number(p.new_floors || 7))
        : Math.max(1, Number(p.old_floors || 5));

      const area = Math.max(250, Number(p.parcel_area_sqm || 650));
      const halfW = clamp(Math.sqrt(area) * 0.56, 11, 20);
      const halfD = halfW * 0.82;
      const floorH = 4.4;

      const hasSetback = state.massingMode === 'new' && Boolean(p.has_setback_floor) && floors > 2;
      const mainFloors = hasSetback ? floors - 1 : floors;
      const zMainTop = mainFloors * floorH;

      // Ground drop shadow
      const shadowCorners = [
        [-halfW + 6, -halfD + 6],
        [halfW + 9, -halfD + 6],
        [halfW + 9, halfD + 9],
        [-halfW + 6, halfD + 9],
      ].map(([dx, dy]) => projectIsoPoint(item.mx + dx, item.my + dy, 0, centerX, centerY));
      drawQuad(shadowCorners, `rgba(15, 23, 42, ${0.16 * alpha})`, null);

      // Selection / Hover halo ring on ground
      if (isSelected || isHovered) {
        const haloPad = isSelected ? 1.52 : 1.32;
        const haloCorners = [
          [-halfW * haloPad, -halfD * haloPad],
          [halfW * haloPad, -halfD * haloPad],
          [halfW * haloPad, halfD * haloPad],
          [-halfW * haloPad, halfD * haloPad],
        ].map(([dx, dy]) => projectIsoPoint(item.mx + dx, item.my + dy, 0, centerX, centerY));
        drawQuad(
          haloCorners,
          isSelected ? 'rgba(37, 99, 235, 0.20)' : 'rgba(15, 41, 66, 0.12)',
          isSelected ? '#1d4ed8' : '#0f2942',
          isSelected ? 2.4 : 1.6
        );
      }

      // Main extruded prism
      const mainBox = drawExtrudedBox({
        cx: item.mx,
        cy: item.my,
        halfW,
        halfD,
        z0: 0,
        z1: zMainTop,
        centerX,
        centerY,
        baseHex: color,
        alpha,
        floors: mainFloors,
        drawSlabs: true,
      });

      let topAnchor = mainBox.topCenter;
      let topZ = zMainTop;

      // Stepped setback floor
      if (hasSetback) {
        const setbackTop = zMainTop + floorH;
        const setbackBox = drawExtrudedBox({
          cx: item.mx,
          cy: item.my,
          halfW: halfW * 0.76,
          halfD: halfD * 0.76,
          z0: zMainTop,
          z1: setbackTop,
          centerX,
          centerY,
          baseHex: color,
          alpha,
          floors: 1,
          drawSlabs: false,
        });
        topAnchor = setbackBox.topCenter;
        topZ = setbackTop;
      }

      // Sloped 3D Mansard Roof prism
      if (state.massingMode === 'new' && p.mansard_status && p.mansard_status !== 'YOK') {
        const mansardTop = topZ + floorH * 1.15;
        const mansardRes = drawMansardRoofPrism({
          cx: item.mx,
          cy: item.my,
          halfW: hasSetback ? halfW * 0.76 : halfW,
          halfD: hasSetback ? halfD * 0.76 : halfD,
          z0: topZ,
          z1: mansardTop,
          centerX,
          centerY,
          status: p.mansard_status,
          alpha,
        });
        topAnchor = mansardRes.topCenter;
      }

      // Store clickable hit bounding box (padded slightly for easy clicking)
      const allPts = [...mainBox.bottom, ...mainBox.top, topAnchor];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const pt of allPts) {
        if (pt.sx < minX) minX = pt.sx;
        if (pt.sx > maxX) maxX = pt.sx;
        if (pt.sy < minY) minY = pt.sy;
        if (pt.sy > maxY) maxY = pt.sy;
      }
      state.hitRegions.push({
        id: p.id,
        project: p,
        bbox: { minX: minX - 4, maxX: maxX + 4, minY: minY - 6, maxY: maxY + 4 },
        poly: [
          [minX - 4, minY - 6],
          [maxX + 4, minY - 6],
          [maxX + 4, maxY + 4],
          [minX - 4, maxY + 4],
        ],
      });

      badgeQueue.push({
        project: p,
        floors,
        isSelected,
        isHovered,
        isDimmed,
        x: topAnchor.sx,
        y: topAnchor.sy - 12,
      });
    }

    // 6. Floating Turkish code/floor badges (selected & hovered rendered last on top)
    badgeQueue.sort((a, b) => {
      const pa = a.isSelected ? 2 : a.isHovered ? 1 : 0;
      const pb = b.isSelected ? 2 : b.isHovered ? 1 : 0;
      return pa - pb;
    });

    const placedBoxes = [];
    for (const b of badgeQueue) {
      if (b.isDimmed && !b.isSelected && !b.isHovered) continue;
      const warnTag = state.massingMode === 'new' && b.project.mansard_status === 'IPTAL_RISKI' ? ' ⚠' : '';
      const text = `${b.project.code} • ${b.floors} Kat${warnTag}`;
      ctx.font = b.isSelected || b.isHovered
        ? '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
        : '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const tw = ctx.measureText(text).width;
      const pw = tw + 12;
      const ph = 20;
      const bx = clamp(b.x - pw * 0.5, 8, width - pw - 8);
      const by = clamp(b.y - ph, 8, height - ph - 8);

      // Avoid cluttering non-selected overlapping badges
      const overlaps = placedBoxes.some(
        (r) => !(bx + pw < r.x || bx > r.x + r.w || by + ph < r.y || by > r.y + r.h)
      );
      if (overlaps && !b.isSelected && !b.isHovered) continue;
      placedBoxes.push({ x: bx, y: by, w: pw, h: ph });

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(bx, by, pw, ph, 6);
      ctx.fillStyle = b.isSelected
        ? '#0f2942'
        : b.isHovered
          ? '#1e40af'
          : 'rgba(255, 255, 255, 0.92)';
      ctx.fill();
      ctx.strokeStyle = b.isSelected ? '#93c5fd' : 'rgba(15, 41, 66, 0.25)';
      ctx.lineWidth = b.isSelected ? 1.5 : 1;
      ctx.stroke();

      ctx.fillStyle = b.isSelected || b.isHovered ? '#ffffff' : '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + pw * 0.5, by + ph * 0.5 + 0.5);
      ctx.restore();
    }

    ctx.restore();
  }

  function updateMapLibreData() {
    const map = state.maplibreMap;
    if (!map || !state.maplibreReady) return;

    const geo = buildMapLibreGeoJSON(state.projects, {
      colorMode: state.colorMode,
      massingMode: state.massingMode,
      selectedProjectId: state.selectedProjectId,
      selectedDistrict: state.selectedDistrict,
      stages: state.stages,
    });

    const mapSources = [
      ['kd-src-base', geo.base],
      ['kd-src-body', geo.body],
      ['kd-src-setback', geo.setback],
      ['kd-src-mansard', geo.mansard],
      ['kd-src-labels', geo.labels],
    ];
    for (const [id, data] of mapSources) {
      const src = map.getSource(id);
      if (src) src.setData(data);
    }
  }

  function destroyMapLibre() {
    clearTimeout(state.maplibreTimer);
    state.maplibreTimer = null;
    state.maplibreReady = false;
    if (state.maplibreMap) {
      try {
        state.maplibreMap.remove();
      } catch (_) {
        // ignore cleanup error
      }
      state.maplibreMap = null;
    }
    maplibreEl.innerHTML = '';
  }

  function fallbackToIsometric(reason) {
    if (state.destroyed) return;
    destroyMapLibre();
    state.engineMode = 'iso';
    maplibreEl.style.display = 'none';
    canvasEl.style.display = 'block';
    syncToolbarAndLegend();
    renderIsometric3D();
    if (reason) {
      statusEl.innerHTML += `<span class="meta-pill badge-info" style="background:rgba(219,234,254,0.92);">${escapeHtml(reason)}</span>`;
    }
  }

  function initMapLibre() {
    if (state.destroyed) return;
    if (!window.maplibregl) {
      fallbackToIsometric('Çevrimdışı 3B Kütle Motoru');
      return;
    }

    destroyMapLibre();
    maplibreEl.style.display = 'block';
    canvasEl.style.display = 'none';

    try {
      const map = new window.maplibregl.Map({
        container: maplibreEl,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center: [28.98, 40.99],
        zoom: 11.2,
        pitch: 58,
        bearing: -18,
        attributionControl: false,
      });

      state.maplibreMap = map;

      // 3.5s seamless fallback if style/tiles hang in offline or restricted environments
      state.maplibreTimer = setTimeout(() => {
        if (!state.maplibreReady && !state.destroyed) {
          fallbackToIsometric('Harita karoları zaman aşımı → 3B İzometrik aktif');
        }
      }, 3500);

      map.on('error', () => {
        if (!state.maplibreReady && !state.destroyed) {
          fallbackToIsometric('Harita karoları yüklenemedi → 3B İzometrik aktif');
        }
      });

      map.on('load', () => {
        if (state.destroyed || state.engineMode !== 'maplibre') return;
        clearTimeout(state.maplibreTimer);
        state.maplibreReady = true;

        const geo = buildMapLibreGeoJSON(state.projects, {
          colorMode: state.colorMode,
          massingMode: state.massingMode,
          selectedProjectId: state.selectedProjectId,
          selectedDistrict: state.selectedDistrict,
          stages: state.stages,
        });

        map.addSource('kd-src-base', { type: 'geojson', data: geo.base });
        map.addSource('kd-src-body', { type: 'geojson', data: geo.body });
        map.addSource('kd-src-setback', { type: 'geojson', data: geo.setback });
        map.addSource('kd-src-mansard', { type: 'geojson', data: geo.mansard });
        map.addSource('kd-src-labels', { type: 'geojson', data: geo.labels });

        map.addLayer({
          id: 'kd-layer-base',
          type: 'fill-extrusion',
          source: 'kd-src-base',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-base': ['get', 'base_height'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-opacity': 0.35,
          },
        });

        map.addLayer({
          id: 'kd-layer-body',
          type: 'fill-extrusion',
          source: 'kd-src-body',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-base': ['get', 'base_height'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-opacity': 0.92,
          },
        });

        map.addLayer({
          id: 'kd-layer-setback',
          type: 'fill-extrusion',
          source: 'kd-src-setback',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-base': ['get', 'base_height'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-opacity': 0.88,
          },
        });

        map.addLayer({
          id: 'kd-layer-mansard',
          type: 'fill-extrusion',
          source: 'kd-src-mansard',
          paint: {
            'fill-extrusion-color': ['get', 'color'],
            'fill-extrusion-base': ['get', 'base_height'],
            'fill-extrusion-height': ['get', 'height'],
            'fill-extrusion-opacity': 0.95,
          },
        });

        map.addLayer({
          id: 'kd-layer-labels',
          type: 'symbol',
          source: 'kd-src-labels',
          layout: {
            'text-field': ['get', 'label'],
            'text-size': 11,
            'text-offset': [0, -1.2],
            'text-anchor': 'bottom',
          },
          paint: {
            'text-color': '#0f172a',
            'text-halo-color': '#ffffff',
            'text-halo-width': 1.5,
          },
        });

        const interactiveLayers = ['kd-layer-body', 'kd-layer-setback', 'kd-layer-mansard', 'kd-layer-base'];
        for (const layerId of interactiveLayers) {
          map.on('click', layerId, (e) => {
            const fid = e.features?.[0]?.properties?.id;
            if (fid != null) {
              state.selectedProjectId = Number(fid);
              updateMapLibreData();
              state.onSelectProject(Number(fid));
            }
          });
          map.on('mouseenter', layerId, () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', layerId, () => {
            map.getCanvas().style.cursor = '';
          });
        }
      });
    } catch (_) {
      fallbackToIsometric('MapLibre başlatılamadı → 3B İzometrik aktif');
    }
  }

  function renderCurrentEngine() {
    syncToolbarAndLegend();
    if (state.engineMode === 'maplibre') {
      if (!state.maplibreMap) {
        initMapLibre();
      } else {
        maplibreEl.style.display = 'block';
        canvasEl.style.display = 'none';
        updateMapLibreData();
      }
    } else {
      maplibreEl.style.display = 'none';
      canvasEl.style.display = 'block';
      renderIsometric3D();
    }
  }

  function focusDistrict(district) {
    state.selectedDistrict = district;
    const preset = DISTRICT_COORDS[district] || DISTRICT_COORDS.Tümü;
    state.focusLng = preset.lng;
    state.focusLat = preset.lat;
    state.zoom = preset.zoom;
    state.panX = 0;
    state.panY = 0;

    if (state.engineMode === 'maplibre' && state.maplibreMap && state.maplibreReady) {
      try {
        state.maplibreMap.flyTo({
          center: [preset.lng, preset.lat],
          zoom: preset.mapZoom,
          duration: 650,
        });
      } catch (_) {
        // ignore
      }
    }
    renderCurrentEngine();
  }

  // Toolbar Event Listeners
  colorSelectEl.addEventListener('change', () => {
    state.colorMode = colorSelectEl.value;
    renderCurrentEngine();
  });

  massingBtn.addEventListener('click', () => {
    state.massingMode = state.massingMode === 'new' ? 'old' : 'new';
    renderCurrentEngine();
  });

  engineBtn.addEventListener('click', () => {
    if (state.engineMode === 'iso') {
      if (!window.maplibregl) {
        fallbackToIsometric('MapLibre kütüphanesi çevrimdışı');
        return;
      }
      state.engineMode = 'maplibre';
      renderCurrentEngine();
    } else {
      destroyMapLibre();
      state.engineMode = 'iso';
      renderCurrentEngine();
    }
  });

  pitchBtn.addEventListener('click', () => {
    const steps = [34, 48, 58, 70];
    const next = steps.find((s) => s > state.pitchDeg + 2) ?? steps[0];
    state.pitchDeg = next;
    if (state.engineMode === 'maplibre' && state.maplibreMap && state.maplibreReady) {
      state.maplibreMap.easeTo({ pitch: next, duration: 300 });
    }
    renderCurrentEngine();
  });

  rotateBtn.addEventListener('click', () => {
    state.yaw += Math.PI / 6;
    if (state.engineMode === 'maplibre' && state.maplibreMap && state.maplibreReady) {
      const bearing = state.maplibreMap.getBearing() + 30;
      state.maplibreMap.easeTo({ bearing, duration: 300 });
    }
    renderCurrentEngine();
  });

  zoomInBtn.addEventListener('click', () => {
    state.zoom = clamp(state.zoom * 1.25, 0.55, 4.5);
    if (state.engineMode === 'maplibre' && state.maplibreMap && state.maplibreReady) {
      state.maplibreMap.zoomIn({ duration: 250 });
    }
    renderCurrentEngine();
  });

  zoomOutBtn.addEventListener('click', () => {
    state.zoom = clamp(state.zoom / 1.25, 0.55, 4.5);
    if (state.engineMode === 'maplibre' && state.maplibreMap && state.maplibreReady) {
      state.maplibreMap.zoomOut({ duration: 250 });
    }
    renderCurrentEngine();
  });

  hudEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.district-chip');
    if (!chip) return;
    focusDistrict(chip.dataset.district || 'Tümü');
  });

  // Canvas Pointer Dragging (rotate / pan) + Click Hit-Testing
  let dragState = null;

  function findHitProject(offsetX, offsetY) {
    for (let i = state.hitRegions.length - 1; i >= 0; i--) {
      const reg = state.hitRegions[i];
      const { minX, maxX, minY, maxY } = reg.bbox;
      if (offsetX >= minX && offsetX <= maxX && offsetY >= minY && offsetY <= maxY) {
        if (pointInPolygon(offsetX, offsetY, reg.poly)) {
          return reg.project;
        }
      }
    }
    return null;
  }

  function updateTooltip(project, offsetX, offsetY) {
    if (!project) {
      tooltipEl.style.display = 'none';
      canvasEl.style.cursor = dragState ? 'grabbing' : 'grab';
      return;
    }
    canvasEl.style.cursor = 'pointer';
    const floors = state.massingMode === 'new' ? project.new_floors : project.old_floors;
    const mansardTxt = project.mansard_status === 'IPTAL_RISKI'
      ? ' • Mansard: İptal Riski'
      : project.mansard_status === 'KAZANILMIS_HAK'
        ? ' • Mansard: Kazanılmış Hak'
        : '';
    tooltipEl.innerHTML = `
      <strong>${escapeHtml(project.code)}</strong> — ${escapeHtml(project.name)}<br>
      <span>${escapeHtml(project.district)} / ${escapeHtml(project.mahalle)} • ${floors} Kat • Risk ${project.risk_score} • %${project.consensus_pct} Uzlaşma${escapeHtml(mansardTxt)}</span>
    `;
    const stageRect = stageEl.getBoundingClientRect();
    const left = clamp(offsetX + 14, 8, Math.max(12, stageRect.width - 260));
    const top = clamp(offsetY - 18, 8, Math.max(12, stageRect.height - 64));
    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${top}px`;
    tooltipEl.style.display = 'block';
  }

  canvasEl.style.cursor = 'grab';

  const onPointerDown = (e) => {
    if (state.engineMode !== 'iso') return;
    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: 0,
      isPan: e.shiftKey || e.button === 2,
    };
    canvasEl.style.cursor = 'grabbing';
    try {
      canvasEl.setPointerCapture(e.pointerId);
    } catch (_) {
      // ignore
    }
  };

  const onPointerMove = (e) => {
    if (state.engineMode !== 'iso') return;
    const rect = canvasEl.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;

    if (dragState && dragState.pointerId === e.pointerId) {
      const dx = e.clientX - dragState.lastX;
      const dy = e.clientY - dragState.lastY;
      dragState.moved += Math.hypot(dx, dy);
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;

      if (dragState.isPan) {
        state.panX += dx;
        state.panY += dy;
      } else {
        state.yaw += dx * 0.008;
        state.pitchDeg = clamp(state.pitchDeg - dy * 0.25, 24, 75);
      }
      tooltipEl.style.display = 'none';
      syncToolbarAndLegend();
      renderIsometric3D();
      return;
    }

    const hit = findHitProject(ox, oy);
    const nextHoverId = hit ? hit.id : null;
    if (nextHoverId !== state.hoveredProjectId) {
      state.hoveredProjectId = nextHoverId;
      renderIsometric3D();
    }
    updateTooltip(hit, ox, oy);
  };

  const onPointerUp = (e) => {
    if (!dragState || dragState.pointerId !== e.pointerId) return;
    const wasClick = dragState.moved < 6;
    dragState = null;
    canvasEl.style.cursor = 'grab';
    try {
      canvasEl.releasePointerCapture(e.pointerId);
    } catch (_) {
      // ignore
    }
    if (wasClick && state.engineMode === 'iso') {
      const rect = canvasEl.getBoundingClientRect();
      const hit = findHitProject(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        state.selectedProjectId = hit.id;
        renderIsometric3D();
        state.onSelectProject(hit.id);
      }
    }
  };

  const onPointerLeave = () => {
    if (state.hoveredProjectId !== null) {
      state.hoveredProjectId = null;
      renderIsometric3D();
    }
    tooltipEl.style.display = 'none';
  };

  const onContextMenu = (e) => {
    if (state.engineMode === 'iso') e.preventDefault();
  };

  const onWheel = (e) => {
    if (state.engineMode !== 'iso') return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    state.zoom = clamp(state.zoom * factor, 0.55, 4.5);
    renderIsometric3D();
  };

  canvasEl.addEventListener('pointerdown', onPointerDown);
  canvasEl.addEventListener('pointermove', onPointerMove);
  canvasEl.addEventListener('pointerup', onPointerUp);
  canvasEl.addEventListener('pointercancel', onPointerUp);
  canvasEl.addEventListener('pointerleave', onPointerLeave);
  canvasEl.addEventListener('contextmenu', onContextMenu);
  canvasEl.addEventListener('wheel', onWheel, { passive: false });

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (state.engineMode === 'iso' && !state.destroyed) {
        renderIsometric3D();
      } else if (state.maplibreMap && !state.destroyed) {
        try {
          state.maplibreMap.resize();
        } catch (_) {
          // ignore
        }
      }
    });
    resizeObserver.observe(stageEl);
  }

  // Initial render
  renderCurrentEngine();

  return {
    updateProjects(nextProjects, nextSelectedId) {
      state.projects = Array.isArray(nextProjects) ? nextProjects : [];
      if (nextSelectedId !== undefined) {
        state.selectedProjectId = nextSelectedId;
      }
      renderCurrentEngine();
    },
    setSelectedProject(projectId) {
      state.selectedProjectId = projectId ?? null;
      const found = state.projects.find((p) => p.id === state.selectedProjectId);
      if (found && state.engineMode === 'maplibre' && state.maplibreMap && state.maplibreReady) {
        try {
          state.maplibreMap.easeTo({
            center: [Number(found.lng), Number(found.lat)],
            duration: 450,
          });
        } catch (_) {
          // ignore
        }
      }
      renderCurrentEngine();
    },
    destroy() {
      state.destroyed = true;
      destroyMapLibre();
      if (resizeObserver) resizeObserver.disconnect();
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('pointermove', onPointerMove);
      canvasEl.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('pointercancel', onPointerUp);
      canvasEl.removeEventListener('pointerleave', onPointerLeave);
      canvasEl.removeEventListener('contextmenu', onContextMenu);
      canvasEl.removeEventListener('wheel', onWheel);
    },
  };
}
