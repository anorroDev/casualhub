// Почта как обязательная часть аккаунта: регистрация по коду из письма, привязка почты у старых аккаунтов, код при
// входе с нового устройства или из новой сети, письмо о входе с «Это не я». Без настроенной почты (mailOn) ничего из
// этого не включается; не ушло письмо с кодом устройства — вход не пускаем и устройство не запоминаем; пускаем только
// админа (и пишем в журнал), чтобы было кому чинить почту.

// что можно не GET-запросом, пока почта не подтверждена
import { tgNotify, tgDrop } from './tg.js';

export const GATE_OK = new Set(['POST /email/link', 'POST /email/link/confirm', 'POST /email/verify', 'POST /email/verify-send',
  'POST /logout', 'POST /login', 'POST /login/code', 'POST /login/device', 'POST /login/notme', 'POST /register',
  'POST /register/confirm', 'POST /password/forgot', 'POST /password/reset', 'POST /ping', 'POST /qr/new', 'POST /qr/poll',
  'POST /mail/unsub', 'POST /account/delete', 'POST /tg/hook']);
export const NEED_EMAIL = 'Сначала привяжи и подтверди почту: пока её нет, в профиле ничего не сохраняется.';

const CODE_MIN = 30;
const CODE_TRIES = 5;
const STALE = 'Код устарел. Начни заново.';
export const NO_CODE = 'Не получилось отправить код на почту, а без него с нового устройства не войти. Попробуй позже или войди с привычного устройства.';

export function makeGate(h) {
  const { json, fail, sha256, randHex, sameHex, byLang, langOf } = h;
  const netKey = (request) => h.netOf(h.clientIp(request));
  const deviceKey = (request) => sha256(h.deviceLabel(request.headers.get('user-agent')) + '|' + netKey(request));
  const origin = (request) => new URL(request.url).origin;

  async function remember(env, uid, request) {
    await env.DB.prepare('INSERT INTO devices (user_id, key, at) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET at = excluded.at')
      .bind(uid, await deviceKey(request), Date.now()).run();
  }

  // код на почту: возвращает билет; письмо не ушло — бросает ошибку, записи не остаётся
  async function sendCode(env, request, kind, uid, email, data, subject, lines) {
    const ticket = randHex(32), id = await sha256(ticket), now = Date.now();
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
    await env.DB.prepare('INSERT INTO mail_codes (id, kind, user_id, email, code_hash, data, tries, expires_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
      .bind(id, kind, uid, email, await sha256(ticket + code), JSON.stringify(data || {}), now + CODE_MIN * 60e3).run();
    const l = langOf(request);
    try {
      await h.sendMail(env, email, byLang(l, ...subject) + ': ' + code,
        [byLang(l, `Код: ${code}`, `Код: ${code}`, `Code: ${code}`), byLang(l, ...lines),
          byLang(l, `Код работает ${CODE_MIN} минут. Если это был не ты, просто не обращай внимания.`,
            `Код діє ${CODE_MIN} хвилин. Якщо це був не ти, просто не зважай.`,
            `The code works for ${CODE_MIN} minutes. If it wasn’t you, just ignore this email.`)],
        byLang(l, 'Открыть сайт', 'Відкрити сайт', 'Open the site'), origin(request) + '/', kind === 'register' || kind === 'link' ? kind : 'code'); // 'code' — из неприкосновенного запаса писем: привязка почты (любой адрес) его не тратит
    } catch (e) {
      await env.DB.prepare('DELETE FROM mail_codes WHERE id = ?').bind(id).run();
      throw e;
    }
    if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM mail_codes WHERE expires_at < ?').bind(now).run();
    return ticket;
  }

  // проверка кода: { row, data } или { res } с отказом. Код одноразовый, попыток — CODE_TRIES
  async function takeCode(env, request, kind, body) {
    const ticket = String(body.ticket || ''), code = String(body.code || '').replace(/\D/g, '');
    if (!/^[0-9a-f]{64}$/.test(ticket)) return { res: fail(400, STALE) };
    const wait = await h.bump(env, 'reset:' + netKey(request), 'loginIp');
    if (wait) return { res: h.tooMany(wait) };
    const id = await sha256(ticket);
    const row = await env.DB.prepare('UPDATE mail_codes SET tries = tries + 1 WHERE id = ? AND kind = ? AND expires_at > ? RETURNING user_id, email, code_hash, data, tries')
      .bind(id, kind, Date.now()).first();
    if (!row || row.tries > CODE_TRIES) return { res: fail(400, STALE) };
    if (!sameHex(await sha256(ticket + code), row.code_hash)) return { res: fail(401, 'Код не подходит.') };
    const del = await env.DB.prepare('DELETE FROM mail_codes WHERE id = ?').bind(id).run();
    if (!(del.meta && del.meta.changes)) return { res: fail(400, STALE) };
    return { row, data: JSON.parse(row.data || '{}') };
  }

  // регистрация: аккаунта нет, пока не введён код
  async function startRegister(env, request, d) {
    const wait = await h.bump(env, 'code-mail:' + d.mail, 'codeSend');
    if (wait) return h.tooMany(wait);
    try {
      const ticket = await sendCode(env, request, 'register', '', d.mail, d,
        ['Код регистрации в Казуал Хабе', 'Код реєстрації в Казуал Хабі', 'Your Casual Hub sign-up code'],
        ['Введи этот код на сайте, чтобы создать аккаунт.', 'Введи цей код на сайті, щоб створити акаунт.', 'Enter this code on the site to create your account.']);
      return json({ needCode: true, ticket, email: d.mail });
    } catch (e) {
      console.error('register mail', e && e.message);
      return fail(502, 'Письмо не ушло, попробуй через пару минут.');
    }
  }

  // вход с незнакомого устройства: ответ с требованием кода или null — пускать сразу
  async function deviceGate(env, u, request) {
    if (!h.mailOn(env) || !u.email || !u.email_ok) return null;
    const known = await env.DB.prepare('SELECT 1 FROM devices WHERE user_id = ? AND key = ?').bind(u.id, await deviceKey(request)).first();
    if (known) return null;
    const wait = await h.bump(env, 'code-dev:' + u.id, 'codeSend');
    if (wait) return h.tooMany(wait);
    try {
      const ticket = await sendCode(env, request, 'device', u.id, u.email, { salt: u.salt },
        ['Код входа в Казуал Хаб', 'Код входу в Казуал Хаб', 'Your Casual Hub login code'],
        [`Вход в аккаунт @${u.uname} с нового устройства или из новой сети. Введи код, чтобы войти.`,
          `Вхід в акаунт @${u.uname} з нового пристрою або з нової мережі. Введи код, щоб увійти.`,
          `Login to @${u.uname} from a new device or network. Enter the code to sign in.`]);
      return json({ error: 'Новое устройство: впиши код из письма.', needDevice: true, ticket }, 401);
    } catch (e) {
      console.error('device code mail failed', e && e.message);
      await env.DB.prepare('DELETE FROM attempts WHERE key = ?').bind('code-dev:' + u.id).run();
      return (await h.isAdmin(env, u)) ? null : fail(503, NO_CODE);
    }
  }

  // состоялся вход: запомнить устройство и отправить письмо с «Это не я»
  async function loggedIn(env, u, request, waitUntil) {
    await remember(env, u.id, request);
    const where = [h.deviceLabel(request.headers.get('user-agent')), request.cf && request.cf.country].filter(Boolean).join(', ') || '?';
    const tg = tgNotify(env, u.id, 'login', { where }, origin(request));
    if (waitUntil) waitUntil(tg); else await tg;
    if (!h.mailOn(env) || !u.email || !u.email_ok) return;
    if (await h.bump(env, 'note-acc:' + u.id, 'loginNote')) return;
    const l = langOf(request);
    const url = `${origin(request)}/opinion/#notme=${await h.mailToken(env, u.id, 'notme', u.email, 7 * 24 * 60)}`;
    const send = h.sendMail(env, u.email, byLang(l, 'Новый вход в Казуал Хаб', 'Новий вхід у Казуал Хаб', 'New login to Casual Hub'),
      byLang(l, [`В аккаунт @${u.uname} вошли: ${where}.`, 'Если это был ты, ничего делать не нужно.'],
        [`В акаунт @${u.uname} увійшли: ${where}.`, 'Якщо це був ти, нічого робити не треба.'],
        [`Someone signed in to @${u.uname}: ${where}.`, 'If it was you, there is nothing to do.']),
      byLang(l, 'Это не я', 'Це не я', 'It wasn’t me'), url, 'login').catch((e) => console.error('login mail', e && e.message));
    if (waitUntil) waitUntil(send); else await send;
  }

  const routes = {
    async 'POST /register/confirm'({ env, request }) {
      const t = await takeCode(env, request, 'register', await h.readBody(request));
      if (t.res) return t.res;
      const d = t.data;
      if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(d.mail).first()) return fail(409, 'На эту почту уже есть аккаунт.');
      if (await env.DB.prepare('SELECT 1 FROM users WHERE uname = ?').bind(d.uname).first()) return fail(409, `Юзернейм @${d.uname} уже занят.`);
      const made = await h.createUser(env, { ...d, request, emailOk: 1 });
      await remember(env, made.user.id, request);
      await h.invited(env, made.user.id, d.invite);
      return json(made);
    },
    // почта у старого аккаунта: с текущим паролем, чтобы чужой сеанс не привязал свою
    async 'POST /email/link'({ env, request, me }) {
      if (!h.mailOn(env)) return fail(503, 'Письма пока не подключены.');
      if (me.email_ok) return json({ ok: true, already: true });
      const { email, password, tfa } = await h.readBody(request);
      const mail = h.cleanEmail(email);
      if (!h.NEW_MAIL_RE.test(mail) || mail.length > 120) return fail(400, 'Нужна почта, например name@mail.com.');
      const tries = await h.bump(env, 'acc:' + me.id, 'loginAcc');
      if (tries) return h.tooMany(tries);
      if (!(await h.passOk(env, me.id, password))) return fail(403, 'Текущий пароль не подходит.');
      if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?').bind(mail, me.id).first()) return fail(409, 'На эту почту уже есть аккаунт.');
      if (h.totpOf(me) && !(tfa && (await h.secondFactor(env, me, tfa)))) return fail(403, tfa ? 'Код не подходит. Возьми свежий из приложения или введи запасной.' : 'Нужен код из приложения-аутентификатора.');
      const wait = (await h.bump(env, 'verify-acc:' + me.id, 'codeSend')) || (await h.bump(env, 'code-mail:' + mail, 'codeSend'));
      if (wait) return h.tooMany(wait);
      try {
        const ticket = await sendCode(env, request, 'link', me.id, mail, {},
          ['Подтверди почту в Казуал Хабе', 'Підтверди пошту в Казуал Хабі', 'Confirm your email for Casual Hub'],
          [`Эту почту указали в аккаунте @${me.handle}. Введи код на сайте.`, `Цю пошту вказали в акаунті @${me.handle}. Введи код на сайті.`, `This email was added to @${me.handle}. Enter the code on the site.`]);
        return json({ needCode: true, ticket, email: mail });
      } catch (e) { return fail(502, 'Письмо не ушло, попробуй через пару минут.'); }
    },
    async 'POST /email/link/confirm'({ env, request, me }) {
      const t = await takeCode(env, request, 'link', await h.readBody(request));
      if (t.res) return t.res;
      if (t.row.user_id !== me.id) return fail(400, STALE);
      if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?').bind(t.row.email, me.id).first()) return fail(409, 'На эту почту уже есть аккаунт.');
      await env.DB.prepare('UPDATE users SET email = ?, email_ok = 1 WHERE id = ?').bind(t.row.email, me.id).run();
      await remember(env, me.id, request);
      return json({ ok: true, email: t.row.email });
    },
    async 'POST /login/device'({ env, request, waitUntil }) {
      const t = await takeCode(env, request, 'device', await h.readBody(request));
      if (t.res) return t.res;
      const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.row.user_id).first();
      // пароль или почту сменили, пока шло письмо, — код уже не годится
      if (!u || u.salt !== t.data.salt || u.email !== t.row.email) return fail(400, STALE);
      if (u.banned) return fail(403, 'Аккаунт заблокирован администрацией' + (u.ban_reason ? ': ' + u.ban_reason : '.'));
      const token = await h.newSession(env, u.id, request);
      await loggedIn(env, u, request, waitUntil);
      return json({ token, user: h.ownUser(u) });
    },
    // «Это не я» из письма о входе: все сеансы и знакомые устройства долой, дальше — новый пароль
    async 'POST /login/notme'({ env, request }) {
      const { token } = await h.readBody(request);
      const OLD = 'Ссылка устарела или уже использована. Смени пароль через «Забыли пароль».';
      if (!/^[0-9a-f]{64}$/.test(String(token || ''))) return fail(400, OLD);
      const wait = await h.bump(env, 'reset:' + netKey(request), 'loginIp');
      if (wait) return h.tooMany(wait);
      const row = await env.DB.prepare("UPDATE mail_tokens SET used = 1 WHERE hash = ? AND kind = 'notme' AND used IS NOT 1 AND expires_at > ? RETURNING user_id, email")
        .bind(await sha256(token), Date.now()).first();
      if (!row) return fail(400, OLD);
      const u = await env.DB.prepare('SELECT id, email FROM users WHERE id = ?').bind(row.user_id).first();
      if (!u || u.email !== row.email) return fail(400, OLD);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
        env.DB.prepare('DELETE FROM admin_sessions WHERE user_id = ?').bind(u.id),
        env.DB.prepare('DELETE FROM devices WHERE user_id = ?').bind(u.id),
        env.DB.prepare("DELETE FROM mail_codes WHERE user_id = ?").bind(u.id),
        env.DB.prepare(`UPDATE users SET ${h.NO_FREE_SQL} WHERE id = ?`).bind(u.id),
      ]);
      await tgDrop(env, u.id);
      await h.dropped(env, u.id);
      return json({ ok: true, reset: await h.mailToken(env, u.id, 'reset', u.email, 60) });
    },
  };

  return { routes, startRegister, deviceGate, loggedIn };
}
