import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from './db.mjs';
import { createAppServer } from './app-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DB_PATH || path.resolve(__dirname, '..', 'data', 'kentsel_donusum.db');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';

const db = createDatabase(dbPath);
const server = createAppServer(db);

server.listen(port, host, () => {
  console.log(`KENTDÖNÜŞÜM sunucusu çalışıyor: http://${host}:${port}`);
});
