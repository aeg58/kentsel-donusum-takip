import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createDatabase, GUARDRAIL_ERROR_MSG } from '../src/db.mjs';
import { createRequestHandler } from '../src/app-server.mjs';
import {
  calculateSupportPackage,
  calculateLoanSchedule,
  calculateKdvAndFees,
} from '../src/domain-rules.mjs';

function createTestContext() {
  const db = createDatabase(':memory:');
  const handler = createRequestHandler(db);

  async function request(method, urlPath, jsonBody = null) {
    const payload = jsonBody ? Buffer.from(JSON.stringify(jsonBody), 'utf8') : null;
    const req = Readable.from(payload ? [payload] : []);
    req.method = method;
    req.url = urlPath;
    req.headers = payload ? { 'content-type': 'application/json' } : {};

    let statusCode = 200;
    let headers = {};
    const chunks = [];
    const res = {
      writeHead(code, hdrs = {}) {
        statusCode = code;
        headers = hdrs;
      },
      end(chunk) {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
      },
    };

    await handler(req, res);
    const text = Buffer.concat(chunks).toString('utf8');
    return {
      status: statusCode,
      headers,
      text,
      json: () => JSON.parse(text),
    };
  }

  return { db, request, close: () => db.close() };
}

test('GET /api/bootstrap returns V2 Istanbul projects, contractors, YAMBİS H-group overload, and shields', async () => {
  const ctx = createTestContext();
  try {
    const res = await ctx.request('GET', '/api/bootstrap');
    assert.equal(res.status, 200);
    const data = res.json();

    assert.equal(data.stages.length, 9);
    assert.equal(data.projects.length, 10);
    assert.equal(data.contractors.length, 4);
    assert.ok(data.districtStats.length >= 6);

    const hGroup = data.contractors.find((c) => c.yambis_group === 'H');
    assert.ok(hGroup);
    assert.equal(hGroup.risk_status, 'kritik');
    assert.ok(hGroup.kapasite_asim_skoru > 1.5);

    const cinar = data.projects.find((p) => p.code === 'KD-2026-101');
    assert.ok(cinar.shields.apse_alert);
    assert.ok(cinar.shields.mansard_alert);

    const aksaray = data.projects.find((p) => p.code === 'KD-2026-106');
    assert.equal(aksaray.shields.karot_abuse_alert, true);
  } finally {
    ctx.close();
  }
});

test('Domain rules: Yarısı Bizden 1st vs 2nd unit, m. 16/7 exclusivity, TÜFE/2 loan, and marginal KDV', () => {
  const firstFlat = calculateSupportPackage({
    unit_type: 'konut',
    unit_order: 1,
    occupant_type: 'MALIK',
    program_type: 'YARISI_BIZDEN',
    income_bracket: 'LOW_2MW',
    is_retiree: true,
    pera_de: true,
    estimated_unit_cost_tl: 4000000,
  });
  assert.equal(firstFlat.grant_tl, 875000);
  assert.equal(firstFlat.loan_tl, 875000);
  assert.equal(firstFlat.evac_owner_tl, 125000);
  assert.equal(firstFlat.evac_tenant_tl, 0);
  assert.equal(firstFlat.ministry_rent_total_tl, 0); // m. 16/7 exclusivity
  assert.equal(firstFlat.ibb_subsidy_pct, 65);
  assert.equal(firstFlat.ibb_monthly_rent_tl, 12000);

  const secondFlatWithTenant = calculateSupportPackage({
    unit_type: 'konut',
    unit_order: 2,
    occupant_type: 'KIRACI',
    program_type: 'YARISI_BIZDEN',
  });
  assert.equal(secondFlatWithTenant.grant_tl, 0);
  assert.equal(secondFlatWithTenant.loan_tl, 1750000);
  assert.equal(secondFlatWithTenant.evac_owner_tl, 0);
  assert.equal(secondFlatWithTenant.evac_tenant_tl, 125000);

  const schedule = calculateLoanSchedule(875000, 30);
  assert.equal(schedule.grace_months, 24);
  assert.equal(schedule.years.length, 10);
  assert.equal(schedule.years[0].index_rate_pct, 0);
  assert.equal(schedule.years[1].index_rate_pct, 15);

  const kdvSmall = calculateKdvAndFees('konut', 110, 5000000);
  assert.equal(kdvSmall.effective_kdv_pct, 1);
  const kdvLarge = calculateKdvAndFees('konut', 200, 10000000);
  // 150*1% + 50*20% -> 5.75%
  assert.equal(kdvLarge.effective_kdv_pct, 5.75);
});

test('POST /api/simulate-finance returns support, loanSchedule, and kdvAndFees', async () => {
  const ctx = createTestContext();
  try {
    const res = await ctx.request('POST', '/api/simulate-finance', {
      unit_type: 'isyeri',
      unit_order: 1,
      occupant_type: 'MALIK',
      program_type: 'YARISI_BIZDEN',
      net_sqm: 80,
      unit_value_tl: 8000000,
      annual_tufe_pct: 28,
    });
    assert.equal(res.status, 200);
    const body = res.json();
    assert.equal(body.support.grant_tl, 437500);
    assert.equal(body.support.loan_tl, 437500);
    assert.equal(body.kdvAndFees.effective_kdv_pct, 20);
    assert.equal(body.loanSchedule.years.length, 10);
  } finally {
    ctx.close();
  }
});

test('PATCH /api/owners/:id updates 50%+1 Salt Çoğunluk, m. 16/7 support choice, and Sükna request', async () => {
  const ctx = createTestContext();
  try {
    const bootRes = await ctx.request('GET', '/api/bootstrap');
    const boot = bootRes.json();
    const cinar = boot.projects.find((p) => p.code === 'KD-2026-101');
    assert.equal(cinar.consensus_pct, 47);
    assert.equal(cinar.salt_cogunluk_ok, false);

    const detail = (await ctx.request('GET', `/api/projects/${cinar.id}`)).json();
    const mehmet = detail.owners.find((o) => o.full_name === 'Mehmet Aksoy');
    const sabriye = detail.owners.find((o) => o.full_name.includes('Sabriye'));

    const res1 = await ctx.request('PATCH', `/api/owners/${mehmet.id}`, { consensus_status: 'kabul' });
    assert.equal(res1.status, 200);
    assert.equal(res1.json().projectDetail.project.consensus_pct, 67);
    assert.equal(res1.json().projectDetail.project.salt_cogunluk_ok, true);
    assert.equal(res1.json().projectDetail.project.shields.retiree_social_shield, true);

    const res2 = await ctx.request('PATCH', `/api/owners/${sabriye.id}`, {
      support_choice: 'YARISI_BIZDEN',
      sukna_requested: true,
    });
    assert.equal(res2.status, 200);
    assert.equal(res2.json().owner.monthly_aid_tl, 0);
    assert.equal(res2.json().owner.sukna_requested, 1);
  } finally {
    ctx.close();
  }
});

test('6306 demolition safety guardrail blocks Yıkım until all utility cutoffs and asbestos are cleared', async () => {
  const ctx = createTestContext();
  try {
    const boot = (await ctx.request('GET', '/api/bootstrap')).json();
    const bakirkoy = boot.projects.find((p) => p.code === 'KD-2026-102');
    assert.equal(bakirkoy.cutoffs_ready, false);

    const blocked = await ctx.request('PATCH', `/api/projects/${bakirkoy.id}`, { stage: 'yikim' });
    assert.equal(blocked.status, 400);
    assert.equal(blocked.json().error, GUARDRAIL_ERROR_MSG);

    const allowed = await ctx.request('PATCH', `/api/projects/${bakirkoy.id}`, {
      gas_cut: true,
      evac_complete: true,
      stage: 'yikim',
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.json().project.stage, 'yikim');
  } finally {
    ctx.close();
  }
});

test('POST /api/projects & POST /api/inspections work and GET / serves V2 HTML', async () => {
  const ctx = createTestContext();
  try {
    const created = await ctx.request('POST', '/api/projects', {
      name: 'Menekşe Apartmanı',
      district: 'Kadıköy',
      mahalle: 'Caddebostan Mah.',
      ada: '1550',
      parsel: '12',
      address: 'Plaj Yolu Sok. No: 7, Kadıköy',
      construct_year: 1985,
      unit_count: 14,
      risk_level: 'cok_yuksek',
    });
    assert.equal(created.status, 201);
    const pId = created.json().project.id;

    const insp = await ctx.request('POST', '/api/inspections', {
      project_id: pId,
      inspection_type: 'Komşu Ön Delil & Ankraj Kontrolü',
      inspector: 'İnş. Müh. Deniz Kaya',
      result_status: 'uygun',
      summary: 'Komşu binalarda ön delil tespiti noter marifetiyle tamamlandı.',
    });
    assert.equal(insp.status, 201);

    const html = await ctx.request('GET', '/');
    assert.equal(html.status, 200);
    assert.ok(html.text.includes('KENTDÖNÜŞÜM V2'));
    assert.ok(html.text.includes('mobile-bottom-nav'));
  } finally {
    ctx.close();
  }
});
