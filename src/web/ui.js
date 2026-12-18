/** Server-rendered dashboard UI: Arabic RTL, blue theme, no build step. */

export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const CSS = `
:root{--navy:#050d1f;--deep:#0a1c3d;--card:#0e2247;--line:#1c3767;--blue:#1e6bf1;--sky:#3d8bfd;
--text:#eaf1ff;--muted:#9fb3d1;--green:#2ecc71;--red:#e74c3c;--amber:#f1c40f}
*{box-sizing:border-box}
body{margin:0;background:linear-gradient(160deg,#050d1f,#0a1c3d 60%,#0d2a5c);color:var(--text);
font-family:"Segoe UI",Tahoma,system-ui,sans-serif;min-height:100vh;direction:rtl}
a{color:var(--sky);text-decoration:none}
.wrap{max-width:1180px;margin:0 auto;padding:24px}
header.top{display:flex;align-items:center;justify-content:space-between;padding:18px 0}
.brand{display:flex;align-items:center;gap:12px;font-weight:800;font-size:20px}
.logo{width:42px;height:42px;border-radius:12px;background:linear-gradient(135deg,#1e6bf1,#8fc0ff);
display:grid;place-items:center;font-weight:900;color:#04122c}
.layout{display:grid;grid-template-columns:260px 1fr;gap:22px;align-items:start}
@media(max-width:860px){.layout{grid-template-columns:1fr}}
nav.side{background:rgba(14,34,71,.75);border:1px solid var(--line);border-radius:18px;padding:12px}
nav.side a{display:flex;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;color:var(--text);font-size:14px}
nav.side a:hover{background:#132c58}
nav.side a.active{background:linear-gradient(90deg,rgba(30,107,241,.35),transparent);border:1px solid #2a5cb8}
.card{background:rgba(14,34,71,.8);border:1px solid var(--line);border-radius:18px;padding:22px;margin-bottom:18px}
.card h2{margin:0 0 6px;font-size:19px}
.card p.sub{margin:0 0 18px;color:var(--muted);font-size:13px}
label{display:block;font-size:13px;color:var(--muted);margin:14px 0 6px}
input,select,textarea{width:100%;padding:11px 12px;border-radius:12px;border:1px solid var(--line);
background:#081a36;color:var(--text);font-size:14px;font-family:inherit}
input[type=checkbox]{width:auto;transform:scale(1.25);margin-inline-end:8px}
.row{display:flex;gap:14px;flex-wrap:wrap}
.row>div{flex:1;min-width:220px}
button,.btn{display:inline-block;padding:11px 20px;border-radius:12px;border:0;cursor:pointer;
background:linear-gradient(135deg,#1e6bf1,#3d8bfd);color:#fff;font-weight:700;font-size:14px;font-family:inherit}
button.ghost{background:#12294f;border:1px solid var(--line);color:var(--text)}
.badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;background:#12294f;border:1px solid var(--line)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.stat{background:#0b1e40;border:1px solid var(--line);border-radius:14px;padding:16px}
.stat b{display:block;font-size:26px;margin-bottom:4px}
.stat span{color:var(--muted);font-size:13px}
.guild{display:flex;align-items:center;gap:14px;padding:14px;border:1px solid var(--line);border-radius:16px;background:#0b1e40}
.guild img{width:48px;height:48px;border-radius:12px}
.ok{color:var(--green)}.warn{color:var(--amber)}.err{color:var(--red)}
.toast{padding:12px 16px;border-radius:12px;margin-bottom:16px;background:rgba(46,204,113,.12);border:1px solid #2ecc71}
footer{color:var(--muted);font-size:12px;text-align:center;padding:26px 0}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:right;padding:10px 8px;border-bottom:1px solid var(--line)}
th{color:var(--muted);font-weight:600;font-size:12px}
`;

export function layout({ title, body, user, guilds = [], activeGuild, section, toast }) {
  const nav = [
    ['overview', 'نظرة عامة', '📊'],
    ['welcome', 'الترحيب والوداع', '👋'],
    ['roles', 'الرتب', '🎭'],
    ['tagrole', 'رتبة التاج', '🏷️'],
    ['levels', 'المستويات', '📈'],
    ['giveaway', 'السحوبات', '🎁'],
    ['tickets', 'التذاكر', '🎫'],
    ['applications', 'التقديمات', '📨'],
    ['quote', 'الاقتباسات', '❝'],
    ['islamic', 'المحتوى الإسلامي', '📖'],
    ['ai', 'الشات الذكي', '🤖'],
    ['news', 'الأخبار', '📰'],
    ['logs', 'السجلات', '📋'],
    ['admin', 'الإدارة', '🛡️'],
  ];
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} - TRY BOT</title><style>${CSS}</style></head><body>
<div class="wrap">
<header class="top">
  <div class="brand"><div class="logo">TRY</div><div>TRY BOT<br><span style="font-size:12px;color:var(--muted);font-weight:400">لوحة تحكم السيرفر</span></div></div>
  <div>${user ? `<span class="badge">${esc(user.username)}</span> <a class="btn" href="/logout" style="margin-inline-start:10px">خروج</a>` : ''}</div>
</header>
${activeGuild ? `<div class="layout"><nav class="side">
  <a href="/dashboard" style="color:var(--muted);font-size:12px">↩ كل السيرفرات</a>
  ${nav.map(([id, label, icon]) => `<a href="/g/${activeGuild.id}/${id}" class="${section === id ? 'active' : ''}">${icon} ${label}</a>`).join('')}
</nav><main>` : '<main>'}
${toast ? `<div class="toast">${esc(toast)}</div>` : ''}
${body}
</main>${activeGuild ? '</div>' : ''}
<footer>TRY BOT v2 - استضافة مجانية على Render + Neon</footer>
</div></body></html>`;
}
