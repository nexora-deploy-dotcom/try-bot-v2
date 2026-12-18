/**
 * One-off: make sure the welcome channel exists, switch the welcome system on in
 * the guild config, and post one sample welcome card for the owner.
 * Usage: node scripts/post-welcome.mjs
 */
import { readFile } from 'node:fs/promises';
import { welcomeCard } from '../src/core/welcome-card.js';
import { defaultGuildConfig } from '../src/core/brand.js';

const GUILD = '1583506996626325566';
const GATE = '1583509546322755727';
const RULES = '1583510375285129347';
const SUPPORT = '1583510952643530914';
const API = 'https://discord.com/api/v10';
const token = (await readFile('/tmp/dtoken.txt', 'utf8')).trim();
const auth = { Authorization: 'Bot ' + token };
const j = (r) => r.json();

const guild = await fetch(`${API}/guilds/${GUILD}`, { headers: auth }).then(j);
const channels = await fetch(`${API}/guilds/${GUILD}/channels`, { headers: auth }).then(j);

let welcome = channels.find((c) => c.type === 0 && c.name.includes('الترحيب'));
if (!welcome) {
  const res = await fetch(`${API}/guilds/${GUILD}/channels`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: '〢・👋・الترحيب',
      type: 0,
      parent_id: GATE,
      topic: 'ترحيب تلقائي بكل عضو جديد — كارت بصورة العضو واسمه',
      permission_overwrites: [
        { id: GUILD, type: 0, deny: '2048', allow: '1024' },
        { id: guild.owner_id, type: 1, allow: '2048' },
      ],
    }),
  }).then(j);
  if (!res.id) throw new Error('channel create failed: ' + JSON.stringify(res));
  welcome = res;
}
console.log('welcome channel:', welcome.id, welcome.name);

const member = await fetch(`${API}/guilds/${GUILD}/members/${guild.owner_id}`, { headers: auth }).then(j);
const name = member.nick || member.user.global_name || member.user.username;
const avatarUrl = member.user.avatar
  ? `https://cdn.discordapp.com/avatars/${member.user.id}/${member.user.avatar}.png?size=512`
  : `https://cdn.discordapp.com/embed/avatars/0.png`;
const count = guild.approximate_member_count ?? guild.member_count ?? 0;
const png = await welcomeCard({ avatarUrl, name, memberCount: count });

const text = defaultGuildConfig.welcome.message
  .replaceAll('{user}', `<@${guild.owner_id}>`)
  .replaceAll('{member}', `<@${guild.owner_id}>`)
  .replaceAll('{user.name}', name)
  .replaceAll('{server}', guild.name)
  .replaceAll('{count}', String(count))
  .replaceAll('{rules}', `<#${RULES}>`)
  .replaceAll('{support}', `<#${SUPPORT}>`);

const form = new FormData();
form.append('payload_json', JSON.stringify({ content: text, attachments: [{ id: 0, filename: 'welcome.png' }] }));
form.append('files[0]', new Blob([png], { type: 'image/png' }), 'welcome.png');
const msg = await fetch(`${API}/channels/${welcome.id}/messages`, { method: 'POST', headers: auth, body: form }).then(j);
console.log('message:', msg.id, `https://discord.com/channels/${GUILD}/${welcome.id}/${msg.id}`);

const { pool } = await import('../src/db/pool.js');
await pool.query(
  `INSERT INTO guild_config (guild_id, key, value) VALUES ($1,'welcome',$2)
   ON CONFLICT (guild_id, key) DO UPDATE SET value = guild_config.value || $2::jsonb`,
  [GUILD, JSON.stringify({ enabled: true, channel: welcome.id, card: true, rulesChannel: RULES, supportChannel: SUPPORT })],
);
console.log('welcome config saved');
await pool.end();
