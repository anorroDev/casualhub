// Дописать записи в зашифрованный журнал админки (functions/_lib/admin-changes.js).
// node tools/admin-note.mjs <файл.json> [--d1] — массив { ver, day, title, body }; ключ журнала спросит (или ADMIN_NOTES_KEY).
// --d1 — взять ключ из боевой базы (только чтение, нужен твой вход в wrangler): его туда кладёт админка. Нигде не печатается.
import fs from 'node:fs';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { execSync } from 'node:child_process';

const file = new URL('../functions/_lib/admin-changes.js', import.meta.url);
const add = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
let key = process.env.ADMIN_NOTES_KEY;
if (!key && process.argv.includes('--d1')) {
  const out = execSync('npx wrangler d1 execute casualhub --remote --json --command "SELECT v FROM meta WHERE k = \'admin_notes_key\'"', { encoding: 'utf8' });
  key = JSON.parse(out.slice(out.indexOf('[')))[0].results[0]?.v;
  if (!key) { console.error('В базе ключа нет: открой журнал в админке и введи его там.'); process.exit(1); }
}
if (!key) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  key = await new Promise((done) => rl.question('Ключ журнала админа: ', done));
  rl.close();
}
const k = Buffer.from(String(key).trim(), 'base64');
const src = fs.readFileSync(file, 'utf8');
const old = /NOTES = '([^']+)'/.exec(src)[1];
const box = Buffer.from(old, 'base64');
let notes;
try {
  const d = crypto.createDecipheriv('aes-256-gcm', k, box.subarray(0, 12));
  d.setAuthTag(box.subarray(-16));
  notes = JSON.parse(Buffer.concat([d.update(box.subarray(12, -16)), d.final()]).toString('utf8'));
} catch (e) {
  console.error('Ключ не подходит.');
  process.exit(1);
}
const fresh = add.filter((x) => !notes.some((y) => y.ver === x.ver && y.title === x.title));
const iv = crypto.randomBytes(12);
const c = crypto.createCipheriv('aes-256-gcm', k, iv);
const out = Buffer.concat([iv, c.update(JSON.stringify([...fresh, ...notes]), 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
fs.writeFileSync(file, src.replace(old, out));
console.log(`Добавлено записей: ${fresh.length}. Теперь закоммить functions/_lib/admin-changes.js.`);
