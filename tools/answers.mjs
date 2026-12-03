// Казуал Хаб: зашифрованные ответы игр (functions/_lib/answers.js). Ключ — secret/answers.key или переменная ANSWERS_KEY,
// открытый текст — secret/answers.json (папка secret/ в git не идёт).
//   node tools/answers.mjs open   — расшифровать functions/_lib/answers.sealed.js в secret/answers.json
//   node tools/answers.mjs seal   — зашифровать secret/answers.json в functions/_lib/answers.sealed.js (сверяет со старым
//                                    шифром: тот же ключ, загадки только дописаны в конец, решения не пропали)
//   node tools/answers.mjs check  — расшифровывается ли текущим ключом и что внутри (сколько загадок и задач)
// Ключ сюда не печатается. Новый ключ — только вместе с новым секретом ANSWERS_KEY в Cloudflare Pages.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { seal, open } from '../functions/_lib/answers.js';

const root = new URL('../', import.meta.url);
const at = (p) => new URL(p, root);
const KEY_FILE = at('secret/answers.key'), PLAIN = at('secret/answers.json'), SEALED = at('functions/_lib/answers.sealed.js');
const key = process.env.ANSWERS_KEY || (existsSync(KEY_FILE) ? readFileSync(KEY_FILE, 'utf8').trim() : '');
if (!key) { console.error('Нет ключа: secret/answers.key или ANSWERS_KEY'); process.exit(1); }
const sealedNow = () => /export default '([^']+)'/.exec(readFileSync(SEALED, 'utf8'))[1];
const cmd = process.argv[2];

if (cmd === 'open') {
  const d = await open(sealedNow(), key);
  mkdirSync(at('secret/'), { recursive: true });
  writeFileSync(PLAIN, JSON.stringify(d, null, 1) + '\n');
  console.log('secret/answers.json: загадок', d.riddles.length, '· задач дня', Object.keys(d.logic).length);
} else if (cmd === 'seal') {
  const d = JSON.parse(readFileSync(PLAIN, 'utf8'));
  if (!Array.isArray(d.riddles) || !d.logic) throw new Error('В secret/answers.json нужны riddles и logic');
  // сверка со старым шифром (печатаются только номера и id задач, не ответы): тот же ключ — иначе сайт с секретом
  // ANSWERS_KEY шифр не откроет; загадки только дописываются в конец — по их порядку считаются загадка дня и id карточек
  // «Хронологии»; решения задач дня не пропадают. --new-key — новый ключ (тогда и новый секрет в Pages), --force — без сверки
  const flags = new Set(process.argv.slice(3));
  if (!flags.has('--force')) {
    let old = null;
    try { old = await open(sealedNow(), key); } catch (e) {
      if (!flags.has('--new-key')) { console.error('Текущий шифр этим ключом не открывается (ANSWERS_KEY в окружении важнее secret/answers.key). Новый ключ — seal --new-key и тот же ключ в Pages.'); process.exit(1); }
    }
    if (old) {
      const moved = old.riddles.map((r, i) => (d.riddles[i] && d.riddles[i].a === r.a ? 0 : i + 1)).filter(Boolean);
      const lost = Object.keys(old.logic).filter((id) => !(id in d.logic));
      if (moved.length || lost.length) {
        if (moved.length) console.error(`Загадки №${moved.slice(0, 10).join(', №')}${moved.length > 10 ? '…' : ''} поменялись или пропали: старые остаются на своих местах, новые — только в конец.`);
        if (lost.length) console.error(`Пропали решения задач дня: ${lost.join(', ')}.`);
        console.error('Если так и задумано — seal --force.');
        process.exit(1);
      }
    }
  }
  const s = await seal(d, key);
  writeFileSync(SEALED, `// Зашифрованные ответы игр (functions/_lib/answers.js). Руками не править: node tools/answers.mjs open / seal\nexport default '${s}';\n`);
  console.log('answers.sealed.js: загадок', d.riddles.length, '· задач дня', Object.keys(d.logic).length);
} else if (cmd === 'check') {
  const d = await open(sealedNow(), key);
  console.log('расшифровано: загадок', d.riddles.length, '· задач дня', Object.keys(d.logic).length);
} else {
  console.log('node tools/answers.mjs open | seal | check');
}
