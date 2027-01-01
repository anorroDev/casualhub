// «Сайт тебя забывает»: кто не заходил 7 дней и больше, у того профиль пылится (стадии 1–5). Ничего не удаляется.
// Стадию запоминает touchUsers (presence.js) в миг возвращения (captureReturn), каждое серьёзное дело после этого
// снимает одну ступень — считается по журналу xp_log, отдельных записей на действия нет.
// Друзья могут «потыкать» того, кто не заходил 7 дней: письмо и Telegram, не чаще раза в сутки на получателя.
// Вечерний cron в rt (dustCron): письма на 14-й и 30-й день и напоминания в Telegram — запросы пачками.
import { ensureLevels, levelsMode, streakStep, shiftDay } from './levels.js';
import { sendNotice, ensureMailout, ELIGIBLE, mailOn } from './mailout.js';
import { tgOn, tgNotify, tgLinked, tgSendReminders } from './tg.js';
import { sealsExpiring } from './seals.js';

const DAY = 864e5;
export const DUST_DAYS = [7, 14, 30, 60, 90];
export const AWAY_MS = DUST_DAYS[0] * DAY;
export const stageOf = (lastSeen, now) => (lastSeen ? DUST_DAYS.filter((d) => now - lastSeen >= d * DAY).length : 0);
// серьёзные дела: новая оценка, альбом целиком, тир-лист, сбор лотов, доигранная игра (по одному виду на игру)
const SERIOUS = ['rate', 'album_full', 'tier', 'tier_coop', 'tier_coop_host', 'lots_host', 'lot_add', 'king_host', 'bingo_win', 'riddle', 'catch_play', 'pixel', 'hilo',
  'chrono', 'arena_play', 'duel_play', 'tygydyk_play', 'logic_day', 'night_win', 'cukes_play', 'snake_play', 'cellar_play', 'mines_win'].map((k) => `'${k}'`).join(', ');
// сколько ступеней ещё не снято у строки таблицы dust (d — имя таблицы в запросе)
const leftSql = (d) => `MAX(0, ${d}.stage - (SELECT COUNT(*) FROM xp_log x WHERE x.user_id = ${d}.user_id AND x.kind IN (${SERIOUS}) AND x.at >= ${d}.back_at AND x.gone = 0)`
  + ` - (SELECT COUNT(*) FROM lot_rooms r WHERE r.owner_id = ${d}.user_id AND r.created_at >= ${d}.back_at))`;
const marks = (n, from = 1) => Array.from({ length: n }, (_, i) => '?' + (i + from)).join(', ');
const chunks = (a, n = 90) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
// дело после возвращения засчитать можно, только когда опыт пишется всем
export const dustOn = (env) => levelsMode(env) === 'all';

const ready = new WeakSet();
export async function ensureDust(env) {
  if (ready.has(env.DB)) return;
  await ensureLevels(env);
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS dust (user_id TEXT PRIMARY KEY, stage INTEGER NOT NULL, back_at INTEGER NOT NULL)'),
    // at — последнее письмо или тычок; st/ref — о какой ступени и какой отлучке (last_seen) уже писали, tg_* — то же в Telegram
    env.DB.prepare('CREATE TABLE IF NOT EXISTS dust_mail (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL DEFAULT 0, st INTEGER NOT NULL DEFAULT 0, ref INTEGER NOT NULL DEFAULT 0, tg_st INTEGER NOT NULL DEFAULT 0, tg_ref INTEGER NOT NULL DEFAULT 0)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)'),
  ]);
  ready.add(env.DB);
}

// вызывается ДО обновления last_seen: кто вернулся после долгого перерыва, тому записывается пыль
export async function captureReturn(env, ids, now) {
  if (!dustOn(env) || !ids.length) return;
  try {
    await ensureDust(env);
    const stage = `CASE ${DUST_DAYS.map((d, i) => `WHEN last_seen <= ?1 - ${d * DAY} THEN ${i + 1}`).reverse().join(' ')} END`;
    for (const part of chunks(ids)) {
      await env.DB.prepare(`INSERT INTO dust (user_id, stage, back_at) SELECT id, ${stage}, ?1 FROM users WHERE id IN (${marks(part.length, 2)}) AND last_seen <= ?1 - ${AWAY_MS}
        ON CONFLICT(user_id) DO UPDATE SET stage = MAX(excluded.stage, ${leftSql('dust')}), back_at = excluded.back_at`).bind(now, ...part).run();
    }
  } catch (e) { console.error('dust return', e && e.message); }
}

const clipName = (u) => String((u && (u.username || u.handle)) || '?').replace(/\s+/g, ' ').trim().slice(0, 40);
const POKE = {
  ru: (name) => ({ subject: `${name} потыкал тебя`, teaser: 'Твой профиль на Казуал Хабе покрывается пылью. Загляни — пять дел, и он снова как новый.', kicker: 'Тебя зовут', cta: 'Зайти на сайт' }),
  uk: (name) => ({ subject: `${name} потикав тебе`, teaser: 'Твій профіль на Казуал Хабі вкривається пилом. Зазирни — пʼять справ, і він знову як новий.', kicker: 'Тебе кличуть', cta: 'Зайти на сайт' }),
  en: (name) => ({ subject: `${name} poked you`, teaser: 'Your Casual Hub profile is gathering dust. Drop by: five things and it’s like new again.', kicker: 'Someone’s calling', cta: 'Open the site' }),
};
const AWAY = {
  ru: (d) => ({ subject: 'Твой профиль покрывается пылью', teaser: `Тебя не было уже ${d} дней. Всё на месте, ничего не удаляется — загляни и сдуй пыль.`, kicker: 'Давно не виделись', cta: 'Зайти на сайт' }),
  uk: (d) => ({ subject: 'Твій профіль вкривається пилом', teaser: `Тебе не було вже ${d} днів. Усе на місці, нічого не видаляється — зазирни й здмухни пил.`, kicker: 'Давно не бачилися', cta: 'Зайти на сайт' }),
  en: (d) => ({ subject: 'Your profile is gathering dust', teaser: `You’ve been away for ${d} days. Everything is still here — drop by and blow the dust off.`, kicker: 'Long time no see', cta: 'Open the site' }),
};
const contentOf = (make, x, origin) => ({ ru: { ...make.ru(x), items: [] }, uk: { ...make.uk(x), items: [] }, en: { ...make.en(x), items: [] }, link: origin + '/' });

// h: { json, fail, readBody, burst, tooMany }
export function makeDustRoutes(h) {
  const { json, fail } = h;
  return {
    async 'GET /dust'({ env, request, me }) {
      if (!dustOn(env)) return json({ on: false, stage: 0, friends: [] });
      await ensureDust(env);
      const origin = new URL(request.url).origin, now = Date.now();
      // cron в rt сам адреса сайта не знает
      if (/^https:/.test(origin)) await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('site_origin', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1 WHERE meta.v IS NOT ?1").bind(origin).run();
      const cols = `u.id, u.username, u.uname, u.last_seen, u.hide_online, CASE WHEN d.user_id IS NULL OR d.back_at < ${now - DAY} THEN 0 ELSE ${leftSql('d')} END AS rest`;
      const [mine, friends] = await env.DB.batch([
        env.DB.prepare(`SELECT ${cols} FROM users u LEFT JOIN dust d ON d.user_id = u.id WHERE u.id = ?1`).bind(me.id),
        env.DB.prepare(`SELECT ${cols} FROM friendships f JOIN users u ON u.id = (CASE WHEN f.a = ?1 THEN f.b ELSE f.a END) LEFT JOIN dust d ON d.user_id = u.id
          WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0`).bind(me.id),
      ]);
      // остаток пыли после возвращения видит только сам вернувшийся и только первые сутки: кто заходит, тот чистый
      const stage = (u) => Math.max(+u.rest || 0, stageOf(u.last_seen, now));
      const self = (mine.results || [])[0];
      return json({
        on: true, stage: self ? stage(self) : 0,
        // кто скрыл «в сети», тот не выдаёт и давность захода
        friends: (friends.results || []).map((u) => ({ id: u.id, username: u.username, handle: u.uname,
          stage: u.hide_online ? 0 : stageOf(u.last_seen, now), canPoke: !u.hide_online && stageOf(u.last_seen, now) > 0 })),
      });
    },
    async 'POST /dust/poke'({ env, request, me }) {
      if (!dustOn(env)) return fail(404, 'Нет такого адреса.');
      if (h.burst('poke:' + me.id, 10, 60e3)) return h.tooMany(1);
      const { friend } = await h.readBody(request);
      await ensureDust(env);
      const now = Date.now(), id = String(friend || '');
      const u = await env.DB.prepare(`SELECT u.id, u.last_seen, u.hide_online FROM friendships f JOIN users u ON u.id = ?2
        WHERE ((f.a = ?1 AND f.b = ?2) OR (f.a = ?2 AND f.b = ?1)) AND f.status = 'accepted' AND COALESCE(u.banned, 0) = 0`).bind(me.id, id).first();
      if (!u) return fail(404, 'Это не твой друг.');
      if (u.hide_online || !stageOf(u.last_seen, now)) return fail(409, 'Потыкать можно того, кто не заходил неделю.');
      const claim = await env.DB.prepare('INSERT INTO dust_mail (user_id, at) VALUES (?1, ?2) ON CONFLICT(user_id) DO UPDATE SET at = ?2 WHERE dust_mail.at <= ?3').bind(id, now, now - DAY).run();
      if (!(claim.meta && claim.meta.changes)) return fail(429, 'Сегодня этого человека уже тыкали.');
      const origin = new URL(request.url).origin;
      await sendNotice(env, [{ uid: id, content: contentOf(POKE, clipName(me), origin) }], { origin, now });
      await tgNotify(env, id, 'poke', { from: me }, origin);
      return json({ ok: true });
    },
  };
}

// ---------- вечерний cron ----------
async function stageMails(env, origin, now) {
  if (!mailOn(env) || !origin) return 0;
  await ensureMailout(env);
  const due = 'CASE WHEN u.last_seen <= ?1 - 30 * 864e5 THEN 30 ELSE 14 END';
  // давно ушедших (больше 37 дней) не трогаем
  const { results } = await env.DB.prepare(`SELECT u.id, u.last_seen, ${due} AS st FROM users u LEFT JOIN mail_prefs p ON p.user_id = u.id LEFT JOIN dust_mail m ON m.user_id = u.id
    WHERE ${ELIGIBLE} AND u.last_seen <= ?1 - 14 * 864e5 AND u.last_seen > ?1 - 37 * 864e5 AND (m.user_id IS NULL OR (m.at <= ?1 - 864e5 AND (m.ref != u.last_seen OR m.st < ${due}))) LIMIT 90`).bind(now).all();
  const rows = results || [];
  const sent = new Set(await sendNotice(env, rows.map((r) => ({ uid: r.id, content: contentOf(AWAY, +r.st, origin) })), { origin, now }));
  const q = rows.filter((r) => sent.has(r.id)).map((r) => env.DB.prepare('INSERT INTO dust_mail (user_id, at, st, ref) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(user_id) DO UPDATE SET at = ?2, st = ?3, ref = ?4')
    .bind(r.id, now, +r.st, +r.last_seen));
  if (q.length) await env.DB.batch(q);
  return sent.size;
}

const todayIn = (tz, now) => {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)); }
  catch (e) { return new Date(now).toISOString().slice(0, 10); }
};

// одно напоминание на человека за вечер, по важности: пыль, серия, конверт, задания
async function reminders(env, origin, now) {
  if (!tgOn(env)) return 0;
  const linked = await tgLinked(env, now);
  if (!linked.length) return 0;
  const ids = linked.map((l) => l.uid), seen = new Map(), lv = new Map(), seals = new Map();
  for (const part of chunks(ids)) {
    const [a, b] = await env.DB.batch([
      env.DB.prepare(`SELECT u.id, u.last_seen, m.tg_st, m.tg_ref FROM users u LEFT JOIN dust_mail m ON m.user_id = u.id WHERE u.id IN (${marks(part.length)}) AND COALESCE(u.banned, 0) = 0`).bind(...part),
      env.DB.prepare(`SELECT l.user_id, l.tz, l.streak, l.streak_day, l.best_streak, l.freezes, l.freeze_week, l.quest_day,
        (SELECT group_concat(x.ref) FROM xp_log x WHERE x.user_id = l.user_id AND x.kind = 'quest_all' AND x.ref >= ?${part.length + 1}) AS paid
        FROM user_level l WHERE l.user_id IN (${marks(part.length)})`).bind(...part, new Date(now - 2 * DAY).toISOString().slice(0, 10)),
    ]);
    for (const r of a.results || []) seen.set(r.id, r);
    for (const r of b.results || []) lv.set(r.user_id, r);
    for (const [k, v] of await sealsExpiring(env, part, now, DAY)) seals.set(k, v);
  }
  const list = [];
  for (const { uid, prefs } of linked) {
    const u = seen.get(uid);
    if (!u) continue;
    const stage = dustOn(env) ? stageOf(u.last_seen, now) : 0;
    const l = lv.get(uid);
    const today = l && todayIn(l.tz, now);
    if (prefs.dust && stage && now - u.last_seen < 97 * DAY && (+u.tg_ref !== +u.last_seen || +u.tg_st < stage)) {
      list.push({ uid, kind: 'dust', data: { n: Math.floor((now - u.last_seen) / DAY) }, mark: { stage, ref: +u.last_seen } });
    } else if (prefs.streak && l && +l.streak >= 2 && l.streak_day !== today
      && streakStep(l, today).streak > +l.streak && streakStep(l, shiftDay(today, 1)).streak === 1) {
      list.push({ uid, kind: 'streak', data: { n: +l.streak } });
    } else if (prefs.seal && seals.get(uid)) {
      list.push({ uid, kind: 'seal', data: { n: seals.get(uid) } });
    } else if (prefs.quests && l && l.quest_day === today && !String(l.paid || '').split(',').includes(today)) {
      list.push({ uid, kind: 'quests', data: {} });
    }
  }
  const sent = await tgSendReminders(env, list, origin, now);
  const q = list.filter((x) => x.mark && sent.has(x.uid)).map((x) => env.DB.prepare('INSERT INTO dust_mail (user_id, tg_st, tg_ref) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET tg_st = ?2, tg_ref = ?3')
    .bind(x.uid, x.mark.stage, x.mark.ref));
  if (q.length) await env.DB.batch(q);
  return sent.size;
}

// Почтовый ключ есть только у сайта, поэтому тот же обход раз в день (с DAILY_HOUR по UTC) запускает и он сам — после
// первого же запроса к API (onRequest). Отметка в meta — чтобы из всех копий воркера это сделала одна. Cron в rt без
// ключа писем не шлёт и отметку не трогает.
export const DAILY_HOUR = 17;
export async function dustDaily(env, now = Date.now()) {
  if (!dustOn(env) || !mailOn(env) || new Date(now).getUTCHours() < DAILY_HOUR) return null;
  await ensureDust(env);
  const took = await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('dust_day', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1 WHERE meta.v IS NOT ?1")
    .bind(new Date(now).toISOString().slice(0, 10)).run();
  return took.meta.changes ? dustCron(env, now) : null;
}

export async function dustCron(env, now = Date.now()) {
  await ensureDust(env);
  const row = await env.DB.prepare("SELECT v FROM meta WHERE k = 'site_origin'").first();
  const origin = String(env.SITE_ORIGIN || (row && row.v) || '');
  const mails = dustOn(env) ? await stageMails(env, origin, now) : 0;
  return { mails, tg: await reminders(env, origin, now) };
}
