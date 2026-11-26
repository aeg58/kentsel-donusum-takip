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

export const RISK_META = {
  cok_yuksek: { label: 'Çok Yüksek Risk', badge: 'badge-danger', color: '#dc2626' },
  yuksek: { label: 'Yüksek Risk', badge: 'badge-warn', color: '#ea580c' },
  orta: { label: 'Orta Risk', badge: 'badge-info', color: '#2563eb' },
  dusk_yeni: { label: 'Düşük / Yeni', badge: 'badge-ok', color: '#059669' },
};

export const STAGE_COLOR = {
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

export const AID_LABEL = {
  odeniyor: { text: 'Ödeniyor', badge: 'badge-ok' },
  onay_bekliyor: { text: 'Onay Bekliyor', badge: 'badge-warn' },
  basvurulmadi: { text: 'Başvurulmadı', badge: 'badge-neutral' },
  tamamlandi: { text: 'Tamamlandı', badge: 'badge-info' },
};

export const RESULT_META = {
  uygun: { text: 'Uygun', badge: 'badge-ok' },
  eksik_var: { text: 'Eksik Var', badge: 'badge-warn' },
  kritik: { text: 'Kritik Bulgu', badge: 'badge-danger' },
};

export const HAKEDIS_TRANCHES = [
  { id: 'ruhsat', label: 'Yapı Ruhsatı', pct: 0, desc: 'Ön ödeme yok' },
  { id: 'subasman', label: '1. Dilim: Subasman', pct: 30, desc: 'Kat irtifakı + temel üstü' },
  { id: 'kaba', label: '2. Dilim: Taşıyıcı Sistem', pct: 60, desc: 'Kaba inşaat bitimi' },
  { id: 'siva', label: '3. Dilim: Sıva & İnce', pct: 90, desc: 'Sıva seviyesi' },
  { id: 'iskan', label: '4. Dilim: İskân', pct: 100, desc: 'Yapı kullanma izni' },
];

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatTL(val) {
  return `${Math.round(Number(val || 0)).toLocaleString('tr-TR')} TL`;
}

export function stageLabel(stages, stageId) {
  const found = (stages || []).find((s) => s.id === stageId);
  return found ? found.label : stageId;
}

export function stageShort(stages, stageId) {
  const found = (stages || []).find((s) => s.id === stageId);
  return found ? found.short : stageId;
}

export async function apiFetch(url, options = {}) {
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
export function showToast(msg) {
  const el = document.getElementById('global-status');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4200);
}
