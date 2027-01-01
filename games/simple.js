/* Казуал Хаб: общая оболочка простых игр без сложности («Змейка с Васяном», «Васян-сапёр»).
   CasualSimple.create({ id, p, guest }) → { $, overlay, begin(), finish(score, ms), top, auth, who }
   - id — адрес API (/games/<id>/…), p — приставка id в разметке (snCanvas → p = 'sn');
   - begin() — POST /start, возвращает обещание с { run }; finish(score, ms, runP, tok) — POST /score и панель справа;
   - разметку (рекорды, список друзей, #<p>Status в итоге) страница берёт у «Огуречной обороны». */
(() => {
  const U = window.CasualUtil || {}, X = window.CasualPix;
  if (!X) return;
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const GUEST = '<span>Войди, чтобы сохранять рекорды и получать опыт</span> · <a href="/opinion/#login">Войти</a>';
  function create(cfg) {
    const id = cfg.id, p = cfg.p;
    const $ = (s) => document.getElementById(p + s);
    const over = $('Over');
    let best = 0, guestBest = 0, seenToken = null, saveN = 0, onAuth = null;
    const who = () => { try { const u = JSON.parse(localStorage.getItem('ocenshik.user.v1') || 'null'); return u && u.id || ''; } catch (e) { return ''; } };
    const api = {
      $, esc, who, GUEST,
      get best() { return best; },
      overlay(html) { over.innerHTML = `<div class="cg-card">${html}</div>`; over.hidden = false; },
      hideOver() { over.hidden = true; },
      // игра началась: номер игры берём у сервера (без входа его нет — игра идёт «для себя»)
      begin() {
        if (!X.token()) return Promise.resolve(null);
        return X.api('POST', `/games/${id}/start`, {}).catch((e) => ({ error: e && e.message }));
      },
      guestNote: () => (X.token() ? '' : GUEST),
      // сначала сравнить, потом запомнить: иначе свой же счёт гостя никогда не «рекорд»
      noteBest(score) {
        const record = score > (X.token() ? best : guestBest);
        if (!X.token()) guestBest = Math.max(guestBest, score);
        return record;
      },
      async finish(score, ms, runP, tok) {
        const my = ++saveN;
        const say = (html, bad) => { const el = $('Status'); if (el && my === saveN) { el.innerHTML = html; el.classList.toggle('bad', !!bad); } };
        if (!runP) { if (X.token()) say('<span>Эта игра началась без входа — счёт не сохранился</span>', true); return; }
        const moved = () => {
          if (who() === tok) return false;
          if (X.token()) say('<span>Вход сменился посреди игры — счёт не сохранился</span>', true); else say(GUEST);
          return true;
        };
        if (moved()) return;
        say('<span>Сохраняю…</span>');
        const run = await runP;
        if (moved()) return;
        if (!run || !run.run) { say(`<span>${esc((run && run.error) || 'Нет связи с сервером. Счёт не сохранился')}</span>`, true); return; }
        try {
          // связь моргнула — пробуем ещё: один забег дважды не засчитается
          let d;
          for (let i = 0; ; i++) {
            try { d = await X.api('POST', `/games/${id}/score`, { run: run.run, score, ms }); break; }
            catch (e) {
              // 409 на повторе — первый запрос дошёл, потерялся только ответ
              if (e.status === 409 && i) { d = await X.api('GET', `/games/${id}/top`); break; }
              if (e.status || i >= 2) throw e; await new Promise((done) => setTimeout(done, 1500 * (i + 1))); }
          }
          if (who() === tok) api.top(d);
          say(`<span>Сохранено</span>${d.xp ? ` · <span class="xp">+${d.xp} опыта</span>` : ''}`);
        } catch (e) { say(`<span>${esc(e.message)}</span>`, true); }
      },
      top(d) {
        if (!d || !d.all || !d.today) return;
        best = d.all.best || 0;
        if (cfg.onBest) cfg.onBest(best);
        $('Today').textContent = d.today.best;
        $('All').textContent = d.all.best;
        $('TodayN').textContent = d.today.games ? 'Игр сегодня: ' + d.today.games : '';
        const list = d.board || [];
        $('Board').innerHTML = list.map((x, i) => `<li${x.me ? ' class="me"' : ''}><span class="n">${i + 1}</span><span class="who">${x.me ? '<b>Ты</b>' : `<b translate="no">${esc(x.username || x.handle)}</b>`}${x.handle ? `<small><span translate="no">@${esc(x.handle)}</span></small>` : ''}</span><b class="pts">${+x.score || 0}</b></li>`).join('');
        $('Board').hidden = !list.length;
        $('NoFriends').hidden = !!d.friends;
        $('NoGames').hidden = !d.friends || list.some((x) => !x.me);
        $('Friends').hidden = false;
      },
      auth() {
        const t = X.token();
        if (t === seenToken) return;
        seenToken = t;
        $('Guest').hidden = !!t;
        $('Recs').hidden = !t;
        if (!t) { best = guestBest; $('Friends').hidden = true; if (cfg.onBest) cfg.onBest(best); }
        else { best = 0; X.api('GET', `/games/${id}/top`).then((d) => { if (X.token() === t) api.top(d); }).catch(() => {}); }
        if (onAuth) onAuth();
      },
      onAuth(f) { onAuth = f; },
    };
    document.addEventListener('casualhub:auth', api.auth);
    addEventListener('storage', (e) => { if (e.key === null || e.key === 'ocenshik.user.v1' || e.key === 'casualhub.tokens.v1') api.auth(); });
    return api;
  }
  window.CasualSimple = Object.freeze({ create });
})();
