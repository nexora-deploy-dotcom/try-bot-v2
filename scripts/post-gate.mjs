/**
 * One-off: post the Gate panel in القوانين (one panel only) and re-post the
 * welcome sample with the real member count.
 */
import { readFile } from 'node:fs/promises';
import { welcomeCard } from '../src/core/welcome-card.js';
import { defaultGuildConfig } from '../src/core/brand.js';

const GUILD = '1583506996626325566';
const RULES = '1583510375285129347';
const WELCOME = '1583521206080901120';
const API = 'https://discord.com/api/v10';
const token = (await readFile('/tmp/dtoken.txt', 'utf8')).trim();
const auth = { Authorization: 'Bot ' + token };
const j = (r) => r.json();

const guild = await fetch(`${API}/guilds/${GUILD}?with_counts=true`, { headers: auth }).then(j);
const count = guild.approximate_member_count ?? guild.member_count ?? 0;
console.log('member count:', count);

// ---- 1. welcome sample, correct count, replacing the old one
const member = await fetch(`${API}/guilds/${GUILD}/members/${guild.owner_id}`, { headers: auth }).then(j);
const name = member.nick || member.user.global_name || member.user.username;
const avatarUrl = member.user.avatar
  ? `https://cdn.discordapp.com/avatars/${member.user.id}/${member.user.avatar}.png?size=512`
  : `https://cdn.discordapp.com/embed/avatars/0.png`;
const png = await welcomeCard({ avatarUrl, name, memberCount: count });
const text = defaultGuildConfig.welcome.message
  .replaceAll('{user}', `<@${guild.owner_id}>`)
  .replaceAll('{member}', `<@${guild.owner_id}>`)
  .replaceAll('{user.name}', name)
  .replaceAll('{server}', guild.name)
  .replaceAll('{count}', String(count))
  .replaceAll('{rules}', `<#${RULES}>`)
  .replaceAll('{support}', '<#1583510952643530914>');

const old = await fetch(`${API}/channels/${WELCOME}/messages?limit=10`, { headers: auth }).then(j);
for (const m of old) await fetch(`${API}/channels/${WELCOME}/messages/${m.id}`, { method: 'DELETE', headers: auth });

const form = new FormData();
form.append('payload_json', JSON.stringify({ content: text, attachments: [{ id: 0, filename: 'welcome.png' }] }));
form.append('files[0]', new Blob([png], { type: 'image/png' }), 'welcome.png');
const msg = await fetch(`${API}/channels/${WELCOME}/messages`, { method: 'POST', headers: auth, body: form }).then(j);
console.log('welcome:', `https://discord.com/channels/${GUILD}/${WELCOME}/${msg.id}`);

// ---- 2. gate panel in القوانين
const banner = await readFile('assets/art/banner-rules.jpg');
const channels = await fetch(`${API}/guilds/${GUILD}/channels`, { headers: auth }).then(j);
const byName = (n) => channels.find((c) => c.name.includes(n));
const link = (n) => `https://discord.com/channels/${GUILD}/${byName(n)?.id}`;

const container = {
  type: 17,
  accent_color: 0x1e6bf1,
  components: [
    { type: 12, items: [{ media: { url: 'attachment://banner-rules.jpg' } }] },
    { type: 10, content: '### البوابة\nأهلاً بيك في **TRY**. من هنا تبدأ: اقرأ القوانين، خد أدوارك، وتحقق من حسابك.' },
    { type: 14, divider: true, spacing: 1 },
    { type: 10, content: '**1.** القوانين أول حاجة — أي مخالفة ليها عواقب.\n**2.** الأدوار تختارها بنفسك من روم الأدوار.\n**3.** التحقق بيحمي السيرفر من الحسابات الوهمية.' },
    {
      type: 1,
      components: [
        { type: 2, style: 5, label: 'القوانين', url: link('القوانين') },
        { type: 2, style: 5, label: 'الأدوار', url: link('الأدوار') },
        { type: 2, style: 5, label: 'التحقق', url: link('التحقق') },
        { type: 2, style: 5, label: 'الأوامر', url: link('الأوامر') },
      ],
    },
    { type: 14, divider: true, spacing: 1 },
    { type: 10, content: '-# TRY Community' },
  ],
};

const gform = new FormData();
gform.append(
  'payload_json',
  JSON.stringify({
    flags: 1 << 15,
    components: [container],
    attachments: [{ id: 0, filename: 'banner-rules.jpg' }],
  }),
);
gform.append('files[0]', new Blob([banner], { type: 'image/jpeg' }), 'banner-rules.jpg');
const gateMsg = await fetch(`${API}/channels/${RULES}/messages`, { method: 'POST', headers: auth, body: gform }).then(j);
console.log('gate:', gateMsg.id ? `https://discord.com/channels/${GUILD}/${RULES}/${gateMsg.id}` : JSON.stringify(gateMsg).slice(0, 300));
