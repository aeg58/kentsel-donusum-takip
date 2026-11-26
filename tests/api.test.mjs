import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createDatabase, GUARDRAIL_ERROR_MSG } from '../src/db.mjs';
import { createRequestHandler } from '../src/app-server.mjs';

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

test('GET /api/bootstrap returns seeded municipal KPIs, 12 projects, and 9 stages', async () => {
  const ctx = createTestContext();
  try {
    const res = await ctx.request('GET', '/api/bootstrap');
    assert.equal(res.status, 200);
    const data = res.json();

    assert.equal(data.stages.length, 9);
    assert.equal(data.projects.length, 12);
    assert.ok(data.summary.total_units > 100);
    assert.ok(data.summary.total_monthly_aid_tl > 0);
    assert.equal(data.mahalleStats.length, 6);
  } finally {
    ctx.close();
  }
});

test('POST /api/projects creates a new transformation file and updates bootstrap counts', async () => {
  const ctx = createTestContext();
  try {
    const res = await ctx.request('POST', '/api/projects', {
      name: 'Menekşe Apartmanı',
      mahalle: 'Cumhuriyet Mah.',
      ada: '155',
      parsel: '12',
      address: 'Okul Sok. No: 7, Cumhuriyet Mah.',
      construct_year: 1985,
      concrete_grade: 'C12',
      soil_class: 'ZD',
      risk_level: 'cok_yuksek',
      unit_count: 14,
      commercial_count: 2,
    });
    assert.equal(res.status, 201);
    const body = res.json();
    assert.equal(body.project.name, 'Menekşe Apartmanı');
    assert.equal(body.project.stage, 'basvuru');
    assert.equal(body.bootstrap.projects.length, 13);
  } finally {
    ctx.close();
  }
});

test('PATCH /api/owners/:id recalculates 50%+1 Salt Çoğunluk threshold dynamically', async () => {
  const ctx = createTestContext();
  try {
    const bootRes = await ctx.request('GET', '/api/bootstrap');
    const boot = bootRes.json();

    // KD-2026-101 starts at 46.7% (420/900)
    const cinar = boot.projects.find((p) => p.code === 'KD-2026-101');
    assert.ok(cinar);
    assert.equal(cinar.consensus_pct, 46.7);
    assert.equal(cinar.salt_cogunluk_ok, false);

    const detailRes = await ctx.request('GET', `/api/projects/${cinar.id}`);
    const detail = detailRes.json();
    const pendingOwner = detail.owners.find((o) => o.full_name === 'Mehmet Aksoy');
    assert.ok(pendingOwner);

    const patchRes = await ctx.request('PATCH', `/api/owners/${pendingOwner.id}`, {
      consensus_status: 'kabul',
    });
    assert.equal(patchRes.status, 200);
    const updated = patchRes.json();

    // (420 + 180) / 900 = 66.7% -> salt_cogunluk_ok = true
    assert.equal(updated.projectDetail.project.consensus_pct, 66.7);
    assert.equal(updated.projectDetail.project.salt_cogunluk_ok, true);
  } finally {
    ctx.close();
  }
});

test('6306 demolition safety guardrail blocks Yıkım until all utility cutoffs and asbestos are cleared', async () => {
  const ctx = createTestContext();
  try {
    const bootRes = await ctx.request('GET', '/api/bootstrap');
    const boot = bootRes.json();

    // KD-2026-102 is in tahliye stage with gas_cut = 0
    const cumhuriyet = boot.projects.find((p) => p.code === 'KD-2026-102');
    assert.ok(cumhuriyet);
    assert.equal(cumhuriyet.cutoffs_ready, false);

    const blockedRes = await ctx.request('PATCH', `/api/projects/${cumhuriyet.id}`, {
      stage: 'yikim',
    });
    assert.equal(blockedRes.status, 400);
    const blockedBody = blockedRes.json();
    assert.equal(blockedBody.error, GUARDRAIL_ERROR_MSG);

    // Now complete gas_cut and evac_complete, then transition to yikim
    const allowedRes = await ctx.request('PATCH', `/api/projects/${cumhuriyet.id}`, {
      gas_cut: true,
      evac_complete: true,
      stage: 'yikim',
    });
    assert.equal(allowedRes.status, 200);
    const allowedBody = allowedRes.json();
    assert.equal(allowedBody.project.stage, 'yikim');
    assert.equal(allowedBody.project.cutoffs_ready, true);
  } finally {
    ctx.close();
  }
});

test('POST /api/inspections logs a field inspection report and updates project detail', async () => {
  const ctx = createTestContext();
  try {
    const bootRes = await ctx.request('GET', '/api/bootstrap');
    const boot = bootRes.json();
    const target = boot.projects[0];

    const res = await ctx.request('POST', '/api/inspections', {
      project_id: target.id,
      inspection_type: 'Tahliye & Altyapı Kontrolü',
      inspector: 'İnş. Müh. Deniz Kaya',
      result_status: 'uygun',
      summary: 'Saha güvenlik bariyerleri ve sayaç söküm tutanakları doğrulandı.',
    });
    assert.equal(res.status, 201);
    const body = res.json();
    assert.equal(body.inspection.inspector, 'İnş. Müh. Deniz Kaya');
    assert.ok(body.projectDetail.inspections.some((i) => i.inspector === 'İnş. Müh. Deniz Kaya'));
  } finally {
    ctx.close();
  }
});

test('GET / serves index.html with lang="tr"', async () => {
  const ctx = createTestContext();
  try {
    const res = await ctx.request('GET', '/');
    assert.equal(res.status, 200);
    assert.ok(res.text.includes('<html lang="tr">'));
    assert.ok(res.text.includes('KENTDÖNÜŞÜM'));
  } finally {
    ctx.close();
  }
});
