/* Казуал Хаб: «Сайт тебя забывает» — запустение на профиле (GET /api/dust, стадии 1–5) и «Потыкать» друга.
   Стадия 1 — пыль и паутина, со 2-й ползают пауки, с 3-й всё гниёт. Подключается из friends-panel.js.
   Слои не перехватывают нажатия (pointer-events: none). */
(() => {
  'use strict';
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const user = read('ocenshik.user.v1');
  const token = user && (read('casualhub.tokens.v1') || {})[user.id];
  if (!token) return;

  const api = async (path, body) => {
    const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Сервер не ответил, попробуй ещё раз.');
    return d;
  };
  let data = null;
  const friends = new Map();
  const poked = new Map(); // id -> что сказать на кнопке после нажатия
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // одинаковый «случай» от зерна: гниль не должна прыгать при перерисовке
  const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // паутина из угла: лучи и провисающие между ними нити
  const WEB = (() => {
    const rays = [1, 16, 33, 50, 68, 89].map((a) => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);
    const at = (ray, r) => `${(ray[0] * r).toFixed(1)} ${(ray[1] * r).toFixed(1)}`;
    let d = rays.map((ray) => `M0 0L${at(ray, 100)}`).join('');
    [14, 26, 39, 53, 69, 87].forEach((r) => {
      d += `M${at(rays[0], r)}`;
      for (let i = 1; i < rays.length; i++) {
        const mid = [(rays[i - 1][0] + rays[i][0]) / 2, (rays[i - 1][1] + rays[i][1]) / 2];
        d += `Q${at(mid, r * .82)} ${at(rays[i], r)}`;
      }
    });
    return `<svg class="dust-web" viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
  })();
  const webs = (n) => WEB.repeat(n);

  const LEGS = [[-4, -13, -9, -12, -16], [-6, -15, -3, -18, -2], [-6, -15, 5, -18, 10], [-4, -12, 11, -13, 18]];
  const SPIDER = '<svg viewBox="-20 -20 40 40" aria-hidden="true">'
    + [1, -1].map((side) => LEGS.map(([y, kx, ky, ex, ey], i) =>
      `<path class="dust-leg dust-leg${(i + (side > 0 ? 0 : 1)) % 2}" d="M0 ${y / 2}L${side * -kx} ${ky}L${side * -ex} ${ey}"/>`).join('')).join('')
    + '<ellipse class="dust-body" cx="0" cy="5" rx="6.5" ry="8"/><circle class="dust-body" cx="0" cy="-4.5" r="4.2"/>'
    + '<circle class="dust-eye" cx="-1.6" cy="-6.6" r="1"/><circle class="dust-eye" cx="1.6" cy="-6.6" r="1"/></svg>';

  // паук бегает по экрану: замер, повернулся, побежал дальше
  function crawl(el) {
    // бегает только по своему краю экрана: середина и кнопки свободны
    const right = Math.random() < .5;
    const spot = () => {
      const x = Math.random() * Math.min(90, innerWidth * .08);
      return [right ? innerWidth - x : x, Math.random() * innerHeight];
    };
    let [x, y] = spot(), a = Math.random() * 360;
    const pos = () => `translate(${x}px, ${y}px) rotate(${a}deg)`;
    el.style.transform = pos();
    if (still()) return;
    const step = () => {
      if (!el.isConnected) return;
      const from = pos();
      const [nx, ny] = spot();
      const dx = (nx - x) * .5, dy = (ny - y) * .5;
      a = Math.atan2(dy, dx) * 180 / Math.PI + 90;
      const turned = pos();
      x += dx; y += dy;
      el.classList.add('run');
      const run = el.animate([{ transform: from }, { transform: turned, offset: .08 }, { transform: pos() }],
        { duration: 300 + Math.hypot(dx, dy) * 9, easing: 'linear' });
      el.style.transform = pos();
      run.onfinish = () => { el.classList.remove('run'); setTimeout(step, 250 + Math.random() * 2600); };
    };
    setTimeout(step, Math.random() * 1500);
  }

  // гниль: плесень ползёт с краёв, по поверхности — трещины
  function rot(canvas, stage) {
    const box = canvas.parentElement;
    const w = canvas.width = box.clientWidth, h = canvas.height = box.clientHeight;
    const g = canvas.getContext('2d');
    if (!g || !w || !h) return;
    const k = stage - 2, r = rng(91 + stage);
    const size = Math.max(.3, Math.min(1, Math.min(w, h) / 700));
    const edge = () => {
      const side = Math.floor(r() * 4), t = r(), d = r() * r() * .1;
      return side === 0 ? [t * w, d * h] : side === 1 ? [w - d * w, t * h] : side === 2 ? [t * w, h - d * h] : [d * w, t * h];
    };
    const dot = (x, y, rad, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); };
    const blot = (x, y, R) => {
      const paint = g.createRadialGradient(x, y, 0, x, y, R);
      paint.addColorStop(0, 'rgba(22, 17, 6, .92)');
      paint.addColorStop(.55, 'rgba(62, 54, 18, .7)');
      paint.addColorStop(.8, 'rgba(96, 104, 40, .35)');
      paint.addColorStop(1, 'rgba(96, 104, 40, 0)');
      g.fillStyle = paint; g.fillRect(x - R, y - R, R * 2, R * 2);
      for (let i = 0; i < 70; i++) {
        const an = r() * 7, far = R * (.45 + r() * .8);
        dot(x + Math.cos(an) * far, y + Math.sin(an) * far, (.6 + r() * r() * 5) * size,
          ['rgba(20, 16, 6, .85)', 'rgba(104, 112, 42, .75)', 'rgba(158, 168, 104, .6)', 'rgba(74, 46, 18, .8)'][i % 4]);
      }
    };
    const corners = [[0, 0], [w, 0], [0, h], [w, h]];
    corners.forEach(([x, y]) => blot(x, y, (70 + k * 50 + r() * 40) * size));
    for (let i = 0; i < k * 9; i++) { const [x, y] = edge(); blot(x, y, (20 + r() * 36 + k * 9) * size); }
    g.strokeStyle = 'rgba(12, 9, 4, .8)'; g.lineCap = 'round';
    for (let i = 0; i < k * 3; i++) {
      let [x, y] = edge(), an = Math.atan2(h / 2 - y, w / 2 - x);
      for (let j = 0; j < 7 + k * 2; j++) {
        g.lineWidth = Math.max(.6, (4 - j * .35) * size);
        g.beginPath(); g.moveTo(x, y);
        an += (r() - .5) * 1.5;
        x += Math.cos(an) * 26 * size; y += Math.sin(an) * 26 * size;
        g.lineTo(x, y); g.stroke();
      }
    }
  }

  function addRot(layer, stage) {
    if (stage < 3) return;
    const c = document.createElement('canvas');
    c.className = 'dust-rot';
    layer.prepend(c);
    rot(c, stage);
  }

  function veil(el, stage) {
    if (!el || !stage || el.querySelector(':scope > .dust-veil')) return;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.dataset.dust = stage;
    const v = document.createElement('span');
    v.className = 'dust-veil';
    v.setAttribute('aria-hidden', 'true');
    v.innerHTML = webs(stage >= 3 ? 3 : 2);
    el.appendChild(v);
    addRot(v, stage);
  }

  // профиль того, кого забыли, зарастает целиком: и ему самому, и заглянувшему другу
  function page(uid, stage) {
    const key = stage ? `${uid}:${stage}` : '';
    const old = document.querySelector('.dust-page');
    if (old && old.dataset.key === key) return;
    if (old) old.remove();
    if (!stage) return;
    const layer = document.createElement('div');
    layer.className = 'dust-page';
    layer.dataset.key = key;
    layer.dataset.dust = stage;
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = webs(stage >= 3 ? 4 : stage >= 2 ? 3 : 2);
    document.body.appendChild(layer);
    addRot(layer, stage);
    const count = Math.ceil(([0, 0, 1, 2, 3, 4][stage] || 0) / (innerWidth < 700 ? 2 : 1));
    for (let i = 0; i < count; i++) {
      const s = document.createElement('span');
      s.className = 'dust-spider';
      s.innerHTML = SPIDER;
      s.style.setProperty('--k', (.7 + Math.random() * .7).toFixed(2));
      layer.appendChild(s);
      crawl(s);
    }
    if (stage >= 2) layer.insertAdjacentHTML('beforeend', `<span class="dust-hang">${SPIDER}</span>`);
  }

  let redraw = 0;
  addEventListener('resize', () => {
    clearTimeout(redraw);
    redraw = setTimeout(() => document.querySelectorAll('.dust-rot').forEach((c) => rot(c, +c.closest('[data-dust]').dataset.dust)), 200);
  });

  function pokeBtn(id, cls) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls + ' dust-poke';
    b.dataset.dustPoke = id;
    b.textContent = poked.get(id) || 'Потыкать';
    b.disabled = poked.has(id);
    return b;
  }

  function banner() {
    const top = document.querySelector('header.top');
    const home = /^\/(index\.html)?$/.test(location.pathname);
    const own = document.querySelector('#avaWrap[data-me="1"]');
    if (!top || !data.stage || !(home || own) || document.querySelector('.dust-ban')) return;
    const box = document.createElement('aside');
    box.className = 'dust-ban';
    box.innerHTML = `<p><b>Проснись: осталось дел — ${+data.stage}</b></p>
      <details><summary>Что считается</summary><ul>
        <li>Новая оценка</li><li>Тир-лист, свой или общий</li><li>Сбор лотов: создать ссылку для других или провести</li>
        <li>Провести «Царя горы»</li><li>Отгаданная загадка или победа в бинго</li><li>Доигранная партия в любой мини-игре</li><li>Заполненный альбом кадров</li>
      </ul></details>`;
    top.after(box);
  }

  function paint() {
    if (!data) return;
    banner();
    const ava = document.getElementById('avaWrap');
    if (ava && ava.dataset.uid !== undefined) {
      const f = friends.get(ava.dataset.uid);
      const stage = ava.dataset.me === '1' ? data.stage : f ? f.stage : 0;
      veil(ava, stage);
      veil(ava.closest('.hero'), stage);
      page(ava.dataset.uid, stage);
      const acts = f && f.canPoke && document.querySelector('.hero-acts');
      if (acts && !acts.querySelector('.dust-poke')) acts.appendChild(pokeBtn(f.id, 'btn ghost'));
    }
    // строки друзей в окне «Друзья»
    document.querySelectorAll('.fr-row .fp-ava[data-ava]').forEach((a) => {
      const f = friends.get(a.dataset.ava);
      if (!f) return;
      veil(a, f.stage);
      const acts = f.canPoke && a.closest('.fr-row').querySelector('.fr-acts');
      if (acts && !acts.querySelector('.dust-poke')) acts.prepend(pokeBtn(f.id, 'fp-btn'));
    });
  }

  document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('[data-dust-poke]');
    if (!b) return;
    e.preventDefault();
    const id = b.dataset.dustPoke;
    b.disabled = true;
    try { await api('/dust/poke', { friend: id }); poked.set(id, 'Потыкано'); }
    catch (err) { poked.set(id, err.message); }
    b.textContent = poked.get(id);
  }, true);

  api('/dust').then((d) => {
    if (!d.on) return;
    data = d;
    (d.friends || []).forEach((f) => friends.set(f.id, f));
    if (!data.stage && !(d.friends || []).some((f) => f.stage || f.canPoke)) return;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/dust.css';
    // гниль меряет блоки, поэтому рисуем, когда стили уже на месте
    css.onload = css.onerror = () => {
      let queued = false;
      new MutationObserver((recs) => {
        if (queued || window.CasualUtil.quiet(recs)) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; paint(); });
      }).observe(document.body, { childList: true, subtree: true });
      paint();
    };
    document.head.appendChild(css);
  }).catch(() => {});
})();
