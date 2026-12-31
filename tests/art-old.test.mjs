// «Старая графика»: у каждой новой картинки /art/v2/, на которую ссылается сайт, есть прежняя по правилу oldUrl из util.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const util = fs.readFileSync(path.join(root, 'util.js'), 'utf8');
const body = util.slice(util.indexOf('const oldUrl = '), util.indexOf('const artFix'));
const oldUrl = new Function(`${body}; return oldUrl;`)();

test('у каждой новой картинки есть прежняя', () => {
  const files = execSync('git ls-files "*.html" "*.js" "*.css"', { cwd: root, encoding: 'utf8' }).split('\n')
    .filter((f) => f && !f.startsWith('tests/') && !f.startsWith('whatsnew'));
  const missing = [];
  for (const f of files) {
    for (const [u] of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/\/art\/v2\/[\w./-]+\.(?:svg|webp|png)/g)) {
      const old = oldUrl(u);
      if (!fs.existsSync(path.join(root, old))) missing.push(`${f}: ${u} -> ${old}`);
    }
  }
  assert.deepEqual(missing, []);
});
