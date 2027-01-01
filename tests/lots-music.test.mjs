// Фоновая музыка у зрителя сбора (lots/app.js): доигранный трек не включается снова, пока ведущий не объявит новое.
// node --test tests/lots-music.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../lots/app.js', import.meta.url), 'utf8');
const from = src.indexOf('  // фон: с трека, который выбрал ведущий'), to = src.indexOf('  const tsec = ');

// настоящий код фона из страницы; плеер и часы подменены
function viewer(music) {
  const w = { now: 0, played: [], music };
  const CH = { bg: { active: false, id: '' }, win: { active: false, id: '' } };
  const PRESETS = ['vika', 'mk', 'serious', 'chopin', 'eva'].map((id) => ({ id, start: 0 }));
  const ctx = {
    PRESETS, CH, EMB: { yt: {}, failed: false }, Date: { now: () => w.now },
    presetOf: (id) => PRESETS.find((p) => p.id === id) || null,
    liveMusic: () => w.music, musicAt: () => 0, hostSide: () => false, canPlay: () => true,
    paintTrack() {}, applyVolume() {}, stopChannel: (c) => { CH[c].active = false; },
    playChannel: (c, p) => { Object.assign(CH[c], { active: true, id: p.id }); w.played.push(p.id); },
  };
  vm.runInNewContext(src.slice(from, to) + '\nthis.syncBg = syncBg; this.bgNext = bgNext;', ctx);
  w.sync = ctx.syncBg;
  w.ended = () => { ctx.stopChannel('bg'); ctx.bgNext(false); };
  return w;
}
const music = (over) => ({ bg: 'mk', cur: 'mk', at: 1, pause: false, auto: true, ...over });

test('трек доиграл, а ведущий молчит: дальше по списку, без возврата назад', () => {
  const w = viewer(music());
  w.sync();
  w.ended();
  for (let s = 1; s <= 30; s++) { w.now = s * 1000; w.sync(); }
  assert.deepEqual(w.played, ['mk', 'serious']);
});

test('ведущий объявил новое — зритель идёт за ним', () => {
  const w = viewer(music());
  w.sync();
  w.ended();
  w.music = music({ cur: 'chopin', at: 2 });
  w.now = 1000; w.sync();
  assert.deepEqual(w.played, ['mk', 'serious', 'chopin']);
});
