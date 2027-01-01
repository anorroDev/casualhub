// «Приговор Васяна»: дело дня, защита и досье друзей. Данные — /api/verdict… (functions/_lib/verdict.js),
// обвинительную реплику подбирает эта страница: по баллу, разделу и оценке публики.
(() => {
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const token = () => { const u = read('ocenshik.user.v1'); return (u && (read('casualhub.tokens.v1') || {})[u.id]) || ''; };
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const own = (tag, cls, text) => { const n = el(tag, cls, text); n.setAttribute('translate', 'no'); return n; }; // написанное людьми не переводится

  async function api(path, body) {
    const r = await fetch('/api' + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { authorization: 'Bearer ' + token(), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'Не получилось. Попробуй ещё раз.'), { status: r.status });
    return d;
  }

  const LINES = {
    low: ['Подсудимый, такую оценку ставят только из мести.', 'Кот прочитал балл и уронил миску. Объясни.', 'Жестоко. Даже я не так строг к пустой миске.'],
    mid: ['Ни рыба ни мясо. Где твоя позиция, подсудимый?', 'Подозрительно осторожный балл. Кого боишься обидеть?', 'Середнячок? Так оценивают, когда уснули на середине.'],
    high: ['Хвалишь слишком охотно. Тебе за это заплатили?', 'Крепкий балл. А пересматривать будешь или только на словах?', 'Суд сомневается: не накинуто ли за настроение?'],
    top: ['Почти идеально? Суд требует доказательств.', 'Шедевры на дороге не валяются. А у тебя валяются.', 'Такой восторг бывает только у кота при виде корма.'],
  };
  const KIND = {
    film: 'Это кино, а не фон для ужина.', series: 'Досмотрел хоть все сезоны?', anime: 'Аниме, между прочим. Тут за баллы спрашивают строго.',
    manga: 'Мангу листал или читал?', game: 'Игра пройдена или брошена на обучении?', book: 'Книгу. Ты. Прочитал. Проверим.',
    other: 'Суд такого жанра не знает, но осуждает.',
  };
  const CONTRAST = {
    over: 'Публика ставит заметно меньше. Ты против народа!',
    under: 'Публика ставит заметно больше. Все не в ногу, один ты в ногу?',
    same: 'Слово в слово с публикой. Своё мнение есть вообще?',
  };
  const kindOf = (cat) => {
    const c = String(cat).toLowerCase();
    return /аним|anime/.test(c) ? 'anime' : /манг|manga/.test(c) ? 'manga' : /сериал|series/.test(c) ? 'series'
      : /фильм|кино|film|movie/.test(c) ? 'film' : /игр|game/.test(c) ? 'game' : /книг|book/.test(c) ? 'book' : 'other';
  };
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

  function cat() {
    const box = $('vdCat'), V = window.CasualVasyan;
    if (box && V && !box.firstChild) box.innerHTML = V.preview(V.skin(), 4); // svg из vasyan.js, вставляется один раз
  }

  async function contrast(c, out) {
    const kind = kindOf(c.cat);
    if (kind === 'other' || c.total == null) return;
    try {
      const d = await api('/ratings/public?' + new URLSearchParams({ kind, title: c.name }));
      if (!(d.score > 0)) return;
      const diff = c.total - d.score;
      out.textContent = CONTRAST[diff >= 1.5 ? 'over' : diff <= -1.5 ? 'under' : 'same'];
      if (Math.abs(diff) < 1.5 && Math.abs(diff) > 0.5) return;
      out.hidden = false;
      $('vdPub').textContent = d.score;
      $('vdPubBox').hidden = false;
    } catch (e) { /* без оценки публики обвинение остаётся как есть */ }
  }

  const score = (label, value, id, boxId) => {
    const b = el('div', 'vd-score'), v = own('b', '', value);
    if (id) v.id = id;
    if (boxId) b.id = boxId;
    b.append(el('span', '', label), v);
    const n = parseFloat(String(value).replace(',', '.'));
    if (n >= 0) b.dataset.tone = n >= 7.5 ? 'good' : n >= 5 ? 'mid' : 'bad'; // тот же цвет балла, что на сайте
    return b;
  };

  let meId = ''; // своё загруженное фото для плитки берётся из своего аккаунта
  const tileFor = (c, uid) => window.CasualRateTile({ ...c, id: c.rid, total: c.sealed ? null : c.total }, { uid, api });

  // приговор — большинство голосов присяжных
  const ruling = (j) => (!j || !j.n ? null : j.guilty * 2 > j.n ? 'guilty' : j.guilty * 2 < j.n ? 'free' : 'split');
  const RULING = { guilty: 'Виновен', free: 'Оправдан', split: 'Ничья' };
  function juryBox(j) {
    const box = el('div', 'vd-jury'), r = ruling(j);
    box.append(el('h3', '', 'Присяжные'));
    if (!r) { box.append(el('p', 'vd-msg', 'Друзья ещё не голосовали. Приговор вынесет большинство.')); return box; }
    box.dataset.ruling = r;
    const bar = el('div', 'vd-bar'), fill = el('i');
    fill.style.width = Math.round((j.guilty / j.n) * 100) + '%';
    bar.append(fill);
    box.append(el('strong', 'vd-stamp', RULING[r]), bar, el('p', 'vd-msg', `Виновен: ${j.guilty}, оправдать: ${j.n - j.guilty}`));
    return box;
  }

  function showCase(c, day) {
    const box = $('vdCase');
    box.replaceChildren();
    const catBox = el('div', 'vd-cat'); catBox.id = 'vdCat'; catBox.setAttribute('aria-hidden', 'true');
    const band = c.total <= 3 ? 'low' : c.total <= 6 ? 'mid' : c.total <= 8 ? 'high' : 'top';
    const lines = LINES[band];
    const say = el('div', 'vd-say');
    const extra = el('p', 'vd-line'); extra.hidden = true;
    say.append(el('p', 'vd-line vd-main', lines[hash(day + c.rid) % lines.length]), el('p', 'vd-line', KIND[kindOf(c.cat)]), extra);
    const head = el('div', 'vd-top');
    head.append(catBox, say);
    const file = el('div', 'vd-file'), about = el('div', 'vd-about');
    file.append(tileFor(c, meId), about);
    const scores = el('div', 'vd-scores');
    const pub = score('Публика', '', 'vdPub', 'vdPubBox'); pub.hidden = true;
    scores.append(score('Твой балл', c.total), pub);
    about.append(own('h2', 'vd-title', c.name), own('p', 'vd-sub', c.cat), scores, juryBox(c.jury));
    box.append(head, file);

    const msg = el('p', 'vd-msg'); msg.setAttribute('role', 'status');
    const re = el('a', 'btn', 'Переоценить');
    re.href = '/opinion/#r=' + encodeURIComponent(c.rid);
    re.dataset.go = '/opinion/#r=' + encodeURIComponent(c.rid);
    const acts = el('div', 'vd-acts');
    if (c.plea) {
      const p = el('div', 'vd-plea');
      p.append(el('span', '', 'Твоя защита'), own('p', '', c.plea));
      acts.append(re);
      box.append(p, acts);
    } else {
      const form = el('form', 'vd-form'), ta = el('textarea'), btn = el('button', 'btn primary', 'Защищаться');
      ta.maxLength = 280; ta.rows = 3; ta.required = true;
      ta.placeholder = 'Почему такая оценка? Одна попытка.';
      ta.setAttribute('aria-label', 'Текст защиты');
      btn.type = 'submit';
      acts.append(btn, re);
      form.append(ta, acts);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        btn.disabled = true;
        try { const d = await api('/verdict/plea', { text: ta.value }); showCase({ ...c, plea: d.plea }, day); }
        catch (x) { msg.textContent = x.message; btn.disabled = false; }
      });
      box.append(form);
    }
    box.append(msg);
    cat();
    contrast(c, extra);
  }

  function dossierRow(c, uid) {
    const row = el('article', 'vd-row'), body = el('div', 'vd-rowbody'), top = el('div', 'vd-rowtop');
    top.append(own('b', '', c.name), c.sealed ? el('em', '', 'Запечатано') : own('em', '', c.total));
    body.append(top, own('small', '', c.day + ' · ' + c.cat));
    if (c.plea) body.append(own('p', '', c.plea));
    let jury = juryBox(c.jury);
    body.append(jury);
    if (c.open) {
      const vote = el('div', 'vd-vote');
      const buttons = [['Виновен', true], ['Оправдать', false]].map(([label, guilty]) => {
        const b = el('button', 'btn', label);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(c.jury.my === guilty));
        b.addEventListener('click', async () => {
          try {
            const d = await api('/verdict/vote', { u: uid, day: c.day, guilty });
            const next = juryBox(d.jury);
            jury.replaceWith(next); jury = next;
            for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
          } catch (e) { jury.append(el('p', 'vd-msg', e.message)); }
        });
        return b;
      });
      vote.append(...buttons);
      body.append(vote);
    }
    row.append(tileFor(c, uid), body);
    return row;
  }

  async function dossier(id, btn) {
    for (const b of $('vdFriends').children) b.setAttribute('aria-pressed', String(b === btn));
    const out = $('vdDossier');
    out.replaceChildren(el('p', 'vd-msg', 'Загружаю…'));
    try {
      const d = await api('/verdict/dossier?u=' + encodeURIComponent(id));
      if (btn.getAttribute('aria-pressed') !== 'true') return;
      out.replaceChildren(...(d.cases.length ? d.cases.map((c) => dossierRow(c, id)) : [el('p', 'vd-msg', 'Досье пустое: кот до этого человека ещё не добрался.')]));
    } catch (x) { out.replaceChildren(el('p', 'vd-msg', x.message)); }
  }

  const note = (text, href, label) => {
    const a = el('a', 'btn primary', label);
    a.href = href;
    $('vdCase').replaceChildren(el('p', 'vd-msg', text), a);
  };

  let loads = 0;
  async function load() {
    const mine = ++loads;
    if (!token()) { note('Войди, чтобы предстать перед судом.', '/opinion/', 'Войти'); $('vdDos').hidden = true; return; }
    try {
      const d = await api('/verdict');
      if (mine !== loads) return; // пока грузили, сменился вход
      meId = d.me;
      const rec = d.record || { guilty: 0, free: 0 };
      $('vdRecord').textContent = `Оправдан: ${rec.free}, виновен: ${rec.guilty}`;
      $('vdRecord').hidden = !(rec.guilty + rec.free);
      if (d.case) showCase(d.case, d.day);
      else if (d.empty) note('Кот не нашёл ни одной оценки. Сначала оцени что-нибудь.', '/opinion/', 'Оценить');
      else note('Сегодняшнюю улику ты убрал. Новое дело завтра.', '/opinion/', 'Мнение');
      $('vdDos').hidden = false;
      $('vdDossier').replaceChildren();
      $('vdFriends').replaceChildren(...d.friends.map((f) => {
        const b = own('button', 'btn', f.username);
        b.type = 'button';
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', () => dossier(f.id, b));
        return b;
      }));
      $('vdNoFriends').hidden = d.friends.length > 0;
    } catch (x) { if (mine === loads) { $('vdCase').replaceChildren(el('p', 'vd-msg', x.message)); $('vdDos').hidden = true; } }
  }

  addEventListener('load', cat);
  document.addEventListener('casualhub:auth', load);
  addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') load(); });
  load();
})();
