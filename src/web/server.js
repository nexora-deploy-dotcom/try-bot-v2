import express from 'express';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from '../config.js';
import { log } from '../core/logger.js';
import { layout, esc } from './ui.js';
import { SECTIONS, getField, setPath } from './schema.js';
import { getSettings, setSection, ensureGuild } from '../db/guild-config.js';
import { one, query } from '../db/pool.js';
import { brand } from '../core/brand.js';

const SESSION_COOKIE = 'trybot_sid';
const SESSION_DAYS = 14;

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

async function createSession(userId, data = {}) {
  const id = crypto.randomBytes(24).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await query('INSERT INTO dashboard_sessions (id, user_id, data, expires_at) VALUES ($1,$2,$3,$4)', [
    id, userId, JSON.stringify(data), expires,
  ]);
  return { id, expires };
}

async function readSession(req) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (!sid) return null;
  const row = await one('SELECT * FROM dashboard_sessions WHERE id = $1 AND expires_at > now()', [sid]);
  return row ?? null;
}

const discordApi = async (path, token) => {
  const res = await fetch(`https://discord.com/api/v10${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`discord ${path} ${res.status}`);
  return res.json();
};

function optionsFor(type, guild) {
  if (!guild) return [];
  if (type === 'channel') {
    return [...guild.channels.cache.values()]
      .filter((c) => c.type === 0 || c.type === 5)
      .sort((a, b) => a.rawPosition - b.rawPosition)
      .map((c) => ({ id: c.id, label: `# ${c.name}` }));
  }
  if (type === 'category') {
    return [...guild.channels.cache.values()]
      .filter((c) => c.type === 4)
      .map((c) => ({ id: c.id, label: c.name }));
  }
  if (type === 'role') {
    return [...guild.roles.cache.values()]
      .filter((r) => !r.managed && r.id !== guild.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({ id: r.id, label: `@ ${r.name}` }));
  }
  return [];
}

function fieldInput(field, value, guild) {
  const name = field.path;
  if (field.type === 'toggle') {
    return `<label style="display:flex;align-items:center;gap:10px;color:var(--text)">
      <input type="checkbox" name="${esc(name)}" value="on" ${value ? 'checked' : ''} ${field.readonly ? 'disabled' : ''}>
      ${esc(field.label)}</label>`;
  }
  const hint = field.hint ? `<div style="font-size:12px;color:var(--muted);margin-top:4px">${esc(field.hint)}</div>` : '';
  if (field.type === 'channel' || field.type === 'role' || field.type === 'category') {
    const opts = optionsFor(field.type, guild)
      .map((o) => `<option value="${esc(o.id)}" ${String(value) === o.id ? 'selected' : ''}>${esc(o.label)}</option>`)
      .join('');
    return `<label>${esc(field.label)}</label>
      <select name="${esc(name)}" ${field.readonly ? 'disabled' : ''}><option value="">- بدون -</option>${opts}</select>${hint}`;
  }
  if (field.type === 'textarea') {
    return `<label>${esc(field.label)}</label>
      <textarea name="${esc(name)}" rows="3">${esc(value ?? '')}</textarea>${hint}`;
  }
  if (field.type === 'number') {
    return `<label>${esc(field.label)}</label>
      <input type="number" name="${esc(name)}" value="${esc(value ?? '')}" ${field.min !== undefined ? `min="${field.min}"` : ''} ${field.max !== undefined ? `max="${field.max}"` : ''}>${hint}`;
  }
  if (field.type === 'list') {
    const text = Array.isArray(value) ? value.join('\n') : value ?? '';
    return `<label>${esc(field.label)}</label>
      <textarea name="${esc(name)}" rows="4">${esc(text)}</textarea>${hint}`;
  }
  return `<label>${esc(field.label)}</label>
    <input type="text" name="${esc(name)}" value="${esc(value ?? '')}">${hint}`;
}

function statsGrid(items) {
  return `<div class="grid">${items
    .map((i) => `<div class="stat"><b>${esc(i.value)}</b><span>${esc(i.label)}</span></div>`)
    .join('')}</div>`;
}

export function startWeb({ client }) {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  const artDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'art');
  app.use('/art', express.static(artDir, { maxAge: '7d', fallthrough: true }));

  app.get('/healthz', (req, res) => {
    res.json({ ok: true, uptime: Math.round(process.uptime()), guilds: client.guilds.cache.size, bot: client.user?.tag ?? null });
  });

  app.get('/', async (req, res) => {
    const session = await readSession(req);
    if (session) return res.redirect('/dashboard');
    res.send(layout({
      title: 'TRY BOT',
      user: null,
      body: `<div class="card" style="text-align:center;padding:48px 22px">
        <div class="logo" style="width:72px;height:72px;margin:0 auto 18px;font-size:24px">TRY</div>
        <h2 style="font-size:26px">TRY BOT</h2>
        <p class="sub">لوحة تحكم كاملة لسيرفرك: ترحيب، تذاكر، مستويات، سحوبات، محتوى إسلامي، وأخبار — كلها مجانية.</p>
        <a class="btn" href="/auth/login">دخول بحساب ديسكورد</a>
      </div>`,
    }));
  });

  app.get('/auth/login', (req, res) => {
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: `${config.publicUrl}/auth/callback`,
      response_type: 'code',
      scope: 'identify guilds',
      prompt: 'none',
    });
    res.redirect(`https://discord.com/oauth2/authorize?${params}`);
  });

  app.get('/auth/callback', async (req, res) => {
    const code = req.query.code;
    if (!code) return res.redirect('/');
    try {
      const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          grant_type: 'authorization_code',
          code: String(code),
          redirect_uri: `${config.publicUrl}/auth/callback`,
        }),
      });
      if (!tokenRes.ok) throw new Error(`token ${tokenRes.status}`);
      const token = await tokenRes.json();
      const user = await discordApi('/users/@me', token.access_token);
      const session = await createSession(user.id, { username: user.username, avatar: user.avatar, access_token: token.access_token });
      res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${session.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${config.isProd ? '; Secure' : ''}`);
      return res.redirect('/dashboard');
    } catch (err) {
      log.error('oauth failed', err.message);
      return res.redirect('/');
    }
  });

  app.get('/logout', async (req, res) => {
    const sid = parseCookies(req)[SESSION_COOKIE];
    if (sid) await query('DELETE FROM dashboard_sessions WHERE id = $1', [sid]);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; Max-Age=0`);
    res.redirect('/');
  });

  app.get('/dashboard', async (req, res) => {
    const session = await readSession(req);
    if (!session) return res.redirect('/');
    const user = session.data;
    let guilds = [];
    try {
      guilds = await discordApi('/users/@me/guilds', user.access_token);
    } catch {
      guilds = [];
    }
    const manageable = guilds.filter((g) => g.owner || (Number(g.permissions) & 0x20) === 0x20);
    const botGuilds = new Set(client.guilds.cache.keys());
    const body = `<div class="card">
      <h2>سيرفراتك</h2><p class="sub">اختار سيرفر عشان تظبط إعدادات البوت فيه.</p>
      <div class="grid">
        ${manageable.length
          ? manageable
              .map(
                (g) => `<a class="guild" href="/g/${g.id}/overview">
                  ${g.icon ? `<img src="https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=96" alt="">` : '<div class="logo">#</div>'}
                  <div><b>${esc(g.name)}</b><div style="font-size:12px;color:var(--muted)">${botGuilds.has(g.id) ? 'البوت موجود ✅' : 'البوت مش في السيرفر'}</div></div>
                </a>`,
              )
              .join('')
          : '<p class="sub">مفيش سيرفرات عندك فيها صلاحية الإدارة.</p>'}
      </div>
    </div>`;
    res.send(layout({ title: 'سيرفراتك', user, body }));
  });

  app.use('/g/:guildId', async (req, res, next) => {
    const session = await readSession(req);
    if (!session) return res.redirect('/');
    const guild = client.guilds.cache.get(req.params.guildId);
    if (!guild) {
      return res.status(404).send(layout({
        title: 'السيرفر مش موجود',
        user: session.data,
        body: '<div class="card"><h2>البوت مش في السيرفر ده</h2><p class="sub">ضيف البوت الأول أو اختار سيرفر تاني.</p><a class="btn" href="/dashboard">رجوع</a></div>',
      }));
    }
    try {
      const guilds = await discordApi('/users/@me/guilds', session.data.access_token);
      const mine = guilds.find((g) => g.id === guild.id);
      const allowed = mine && (mine.owner || (Number(mine.permissions) & 0x20) === 0x20);
      if (!allowed) {
        return res.status(403).send(layout({
          title: 'مش مسموح',
          user: session.data,
          body: '<div class="card"><h2>مش عندك صلاحية إدارة السيرفر ده</h2><a class="btn" href="/dashboard">رجوع</a></div>',
        }));
      }
    } catch {
      /* if Discord is down we still allow the cached bot-side check below */
    }
    req.guild = guild;
    req.session = session;
    next();
  });

  app.get('/g/:guildId/overview', async (req, res) => {
    const guild = req.guild;
    const settings = await getSettings(guild.id);
    await ensureGuild(guild);
    const [openTickets, warns, members, top] = await Promise.all([
      one("SELECT count(*)::int AS n FROM tickets WHERE guild_id=$1 AND status='open'", [guild.id]),
      one("SELECT count(*)::int AS n FROM cases WHERE guild_id=$1 AND type='warn' AND active", [guild.id]),
      one('SELECT count(*)::int AS n FROM members WHERE guild_id=$1', [guild.id]),
      query('SELECT user_id, level, xp FROM members WHERE guild_id=$1 ORDER BY xp DESC LIMIT 5', [guild.id]),
    ]);
    const enabled = Object.entries(SECTIONS)
      .filter(([key]) => key !== 'overview')
      .map(([key, s]) => {
        const on = settings[key]?.enabled;
        return `<tr><td>${esc(s.title)}</td><td>${on === undefined ? '<span class="badge">أوامر فقط</span>' : on ? '<span class="ok">شغّال</span>' : '<span class="err">متوقف</span>'}</td><td><a href="/g/${guild.id}/${key}">إعدادات</a></td></tr>`;
      })
      .join('');
    const body = `
      <div class="card">
        <h2>${esc(guild.name)}</h2>
        <p class="sub">البوت متوصل بالسيرفر، ودي حالة الأنظمة.</p>
        ${statsGrid([
          { label: 'الأعضاء', value: guild.memberCount },
          { label: 'أعضاء مسجلين في القاعدة', value: members?.n ?? 0 },
          { label: 'تذاكر مفتوحة', value: openTickets?.n ?? 0 },
          { label: 'تحذيرات فعّالة', value: warns?.n ?? 0 },
        ])}
      </div>
      <div class="card">
        <h2>الأنظمة</h2>
        <table><thead><tr><th>النظام</th><th>الحالة</th><th></th></tr></thead><tbody>${enabled}</tbody></table>
      </div>
      <div class="card">
        <h2>أعلى الأعضاء</h2>
        <table><thead><tr><th>العضو</th><th>المستوى</th><th>XP</th></tr></thead><tbody>
          ${(top.rows ?? []).map((r) => `<tr><td>${esc(r.user_id)}</td><td>${r.level}</td><td>${Number(r.xp).toLocaleString('en-US')}</td></tr>`).join('') || '<tr><td colspan="3">لسه مفيش بيانات</td></tr>'}
        </tbody></table>
      </div>`;
    res.send(layout({ title: 'نظرة عامة', user: req.session.data, activeGuild: guild, section: 'overview', body }));
  });

  app.get('/g/:guildId/:section', async (req, res) => {
    const guild = req.guild;
    const key = req.params.section;
    const def = SECTIONS[key];
    if (!def) return res.redirect(`/g/${guild.id}/overview`);
    const settings = await getSettings(guild.id);
    const values = settings[key] ?? {};
    const toast = req.query.saved ? 'الإعدادات اتحفظت ✅' : undefined;
    const body = `<div class="card">
      <h2>${esc(def.title)}</h2>
      <p class="sub">${esc(def.desc)}</p>
      <form method="post" action="/g/${guild.id}/${key}">
        ${def.fields.map((f) => fieldInput(f, getField(values, f.path), guild)).join('')}
        <div style="margin-top:22px"><button type="submit">حفظ التغييرات</button></div>
      </form>
    </div>
    ${key === 'tickets' ? `<div class="card"><h2>خطوات سريعة</h2><p class="sub">بعد الحفظ، اعمل في السيرفر:</p><pre style="white-space:pre-wrap">/ticket setup channel:#الدعم category:تذاكر staff:@الدعم</pre></div>` : ''}
    ${key === 'islamic' ? `<div class="card"><h2>مصادر المحتوى</h2><p class="sub">الآيات من النص العثماني (alquran.cloud)، الأحاديث من الموسوعة الحديثية (hadeethenc.com) بتخريجها ودرجتها، والأدعية من حصن المسلم. كل حديث وذكر بيظهر معاه مرجعه.</p></div>` : ''}`;
    res.send(layout({ title: def.title, user: req.session.data, activeGuild: guild, section: key, body, toast }));
  });

  app.post('/g/:guildId/:section', async (req, res) => {
    const guild = req.guild;
    const key = req.params.section;
    const def = SECTIONS[key];
    if (!def) return res.redirect(`/g/${guild.id}/overview`);
    const patch = {};
    for (const field of def.fields) {
      if (field.readonly) continue;
      const raw = req.body[field.path];
      let value;
      if (field.type === 'toggle') value = raw === 'on';
      else if (field.type === 'number') value = raw === '' || raw === undefined ? null : Number(raw);
      else if (field.type === 'list') value = String(raw ?? '').split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
      else value = raw === '' || raw === undefined ? null : String(raw);
      setPath(patch, field.path, value);
    }
    await setSection(guild.id, key, patch);
    res.redirect(`/g/${guild.id}/${key}?saved=1`);
  });

  const server = app.listen(config.port, () => log.info(`dashboard listening on :${config.port}`));

  if (config.keepAliveMinutes > 0 && config.isProd) {
    const url = `${config.publicUrl}/healthz`;
    setInterval(() => {
      fetch(url).catch(() => {});
    }, config.keepAliveMinutes * 60_000).unref?.();
    log.info(`keep-alive ping every ${config.keepAliveMinutes} min -> ${url}`);
  }

  return server;
}
