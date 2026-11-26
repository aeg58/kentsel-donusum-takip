import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateSupportPackage,
  calculateLoanSchedule,
  calculateKdvAndFees,
} from './domain-rules.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Geçersiz JSON gövdesi.');
    err.statusCode = 400;
    throw err;
  }
}

function serveStaticFile(reqPath, res) {
  const cleanRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, cleanRel);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Erişim reddedildi');
    return;
  }

  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bulunamadı');
    return;
  }

  const ext = path.extname(resolved);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(resolved);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
  });
  res.end(content);
}

export function createRequestHandler(db) {
  return async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = url.pathname;
      const method = req.method || 'GET';

      if (pathname === '/api/bootstrap' && method === 'GET') {
        return sendJson(res, 200, db.getBootstrap());
      }

      if (pathname === '/api/simulate-finance' && method === 'POST') {
        const body = await readJsonBody(req);
        const support = calculateSupportPackage(body);
        const loanSchedule = calculateLoanSchedule(support.loan_tl, body.annual_tufe_pct ?? 30);
        const kdvAndFees = calculateKdvAndFees(
          support.unit_type,
          body.net_sqm ?? 95,
          body.unit_value_tl ?? 6500000
        );
        return sendJson(res, 200, { support, loanSchedule, kdvAndFees });
      }

      const projectMatch = pathname.match(/^\/api\/projects\/(\d+)$/);
      if (projectMatch && method === 'GET') {
        const detail = db.getProjectDetail(projectMatch[1]);
        if (!detail) return sendJson(res, 404, { error: 'Proje dosyası bulunamadı.' });
        return sendJson(res, 200, detail);
      }

      if (pathname === '/api/projects' && method === 'POST') {
        const body = await readJsonBody(req);
        const created = db.createProject(body);
        return sendJson(res, 201, { ...created, bootstrap: db.getBootstrap() });
      }

      if (projectMatch && method === 'PATCH') {
        const body = await readJsonBody(req);
        const updated = db.updateProject(projectMatch[1], body);
        return sendJson(res, 200, { ...updated, bootstrap: db.getBootstrap() });
      }

      if (pathname === '/api/owners' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = db.createOwner(body);
        return sendJson(res, 201, { ...result, bootstrap: db.getBootstrap() });
      }

      const ownerMatch = pathname.match(/^\/api\/owners\/(\d+)$/);
      if (ownerMatch && method === 'PATCH') {
        const body = await readJsonBody(req);
        const result = db.updateOwner(ownerMatch[1], body);
        return sendJson(res, 200, { ...result, bootstrap: db.getBootstrap() });
      }

      if (pathname === '/api/inspections' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = db.createInspection(body);
        return sendJson(res, 201, { ...result, bootstrap: db.getBootstrap() });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'API uç noktası bulunamadı.' });
      }

      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('İzin verilmeyen yöntem');
        return;
      }

      return serveStaticFile(pathname, res);
    } catch (err) {
      const status = err.statusCode || 500;
      return sendJson(res, status, { error: err.message || 'Sunucu hatası oluştu.' });
    }
  };
}

export function createAppServer(db) {
  return http.createServer(createRequestHandler(db));
}
