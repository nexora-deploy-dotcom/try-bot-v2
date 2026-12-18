/**
 * Renders a mockup of a ticket channel with the new control row, so the design
 * can be approved before anything goes live.
 * Output: /downloads/ticket-channel-mockup.png
 *
 * Panels are drawn into a transparent scratch canvas first (so their height is
 * known), then composited over the page background with their panel fills
 * painted underneath the content.
 */
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fontDir = join(root, 'assets', 'fonts');
for (const [f, fam] of [
  ['Cairo-Black.ttf', 'CairoBlack'],
  ['Almarai-Regular.ttf', 'Almarai'],
  ['Almarai-Bold.ttf', 'Almarai'],
  ['Almarai-ExtraBold.ttf', 'Almarai'],
  ['Poppins-Regular.ttf', 'Poppins'],
  ['Poppins-SemiBold.ttf', 'Poppins'],
]) {
  try {
    GlobalFonts.registerFromPath(join(fontDir, f), fam);
  } catch {}
}

const C = {
  bg: '#313338',
  bar: '#2b2d31',
  panel: '#232428',
  accent: '#1e6bf1',
  text: '#f2f3f5',
  soft: '#dbdee1',
  muted: '#949ba4',
  line: '#3f4147',
  danger: '#da373c',
  primary: '#5865f2',
  success: '#248046',
  secondary: '#4e5058',
  disabledBg: '#41434a',
};

const W = 1040;
const HMAX = 2000;
const scratch = createCanvas(W, HMAX);
let ctx = scratch.getContext('2d');
const rects = [];

function panel(x, y, w, h, accent) {
  rects.push({ x, y, w, h, color: C.panel, r: 10 });
  if (accent) rects.push({ x, y, w: 5, h, color: accent, r: 3 });
}

// ---------- icons (vector: no emoji font in this environment) ----------
function icon(kind, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'lock' || kind === 'unlock') {
    ctx.beginPath();
    if (kind === 'lock') ctx.arc(cx, cy - s * 0.1, s * 0.22, Math.PI, 0);
    else ctx.arc(cx + s * 0.14, cy - s * 0.1, s * 0.22, Math.PI, Math.PI * 0.15, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(cx - s * 0.33, cy - s * 0.1, s * 0.66, s * 0.5, s * 0.1);
    ctx.fill();
  } else if (kind === 'plus') {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.33, cy);
    ctx.lineTo(cx + s * 0.33, cy);
    ctx.moveTo(cx, cy - s * 0.33);
    ctx.lineTo(cx, cy + s * 0.33);
    ctx.stroke();
  } else if (kind === 'x') {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.28, cy - s * 0.28);
    ctx.lineTo(cx + s * 0.28, cy + s * 0.28);
    ctx.moveTo(cx + s * 0.28, cy - s * 0.28);
    ctx.lineTo(cx - s * 0.28, cy + s * 0.28);
    ctx.stroke();
  } else if (kind === 'pencil') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 4);
    ctx.beginPath();
    ctx.roundRect(-s * 0.13, -s * 0.36, s * 0.26, s * 0.6, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.13, s * 0.24);
    ctx.lineTo(s * 0.13, s * 0.24);
    ctx.lineTo(0, s * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (kind === 'claim') {
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.17, cy + s * 0.02);
    ctx.lineTo(cx - s * 0.03, cy + s * 0.16);
    ctx.lineTo(cx + s * 0.19, cy - s * 0.14);
    ctx.stroke();
  } else if (kind === 'doc') {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.27, cy - s * 0.38);
    ctx.lineTo(cx + s * 0.11, cy - s * 0.38);
    ctx.lineTo(cx + s * 0.3, cy - s * 0.18);
    ctx.lineTo(cx + s * 0.3, cy + s * 0.38);
    ctx.lineTo(cx - s * 0.27, cy + s * 0.38);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.13, cy - s * 0.02);
    ctx.lineTo(cx + s * 0.16, cy - s * 0.02);
    ctx.moveTo(cx - s * 0.13, cy + s * 0.16);
    ctx.lineTo(cx + s * 0.16, cy + s * 0.16);
    ctx.stroke();
  } else if (kind === 'trash') {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.32, cy - s * 0.24);
    ctx.lineTo(cx + s * 0.32, cy - s * 0.24);
    ctx.moveTo(cx - s * 0.12, cy - s * 0.24);
    ctx.lineTo(cx - s * 0.12, cy - s * 0.34);
    ctx.lineTo(cx + s * 0.12, cy - s * 0.34);
    ctx.lineTo(cx + s * 0.12, cy - s * 0.24);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.24, cy - s * 0.16);
    ctx.lineTo(cx - s * 0.18, cy + s * 0.36);
    ctx.lineTo(cx + s * 0.18, cy + s * 0.36);
    ctx.lineTo(cx + s * 0.24, cy - s * 0.16);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.06, cy - s * 0.06);
    ctx.lineTo(cx - s * 0.06, cy + s * 0.26);
    ctx.moveTo(cx + s * 0.06, cy - s * 0.06);
    ctx.lineTo(cx + s * 0.06, cy + s * 0.26);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- discord button ----------
const STYLE_BG = { danger: C.danger, primary: C.primary, success: C.success, secondary: C.secondary };

function measureButton(b, fontSize) {
  ctx.font = `${fontSize}px CairoBlack`;
  return Math.max(96, Math.round(20 + 18 + 8 + ctx.measureText(b.label).width + 20));
}

function layoutRow(items, avail, fontSize) {
  const widths = items.map((b) => measureButton(b, fontSize));
  const total = widths.reduce((a, b) => a + b, 0) + (items.length - 1) * 10;
  if (total > avail && fontSize > 11) return layoutRow(items, avail, fontSize - 1);
  return { widths, fontSize };
}

function drawRow(items, x, y, avail, height = 38) {
  const { widths, fontSize } = layoutRow(items, avail, 16);
  let bx = x;
  items.forEach((b, i) => {
    const w = widths[i];
    ctx.fillStyle = b.disabled ? C.disabledBg : STYLE_BG[b.style];
    ctx.beginPath();
    ctx.roundRect(bx, y, w, height, 8);
    ctx.fill();
    const textColor = b.disabled ? '#9aa0a6' : '#ffffff';
    icon(b.icon, bx + 22, y + height / 2, 17, textColor);
    ctx.fillStyle = textColor;
    ctx.font = `${fontSize}px CairoBlack`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.label, bx + 40, y + height / 2 + 1);
    bx += w + 10;
  });
  return y + height;
}

// ---------- channel header ----------
let y = 0;
ctx.fillStyle = C.bar;
ctx.fillRect(0, 0, W, 58);
ctx.fillStyle = C.muted;
ctx.font = 'bold 22px Poppins';
ctx.textAlign = 'left';
ctx.textBaseline = 'middle';
ctx.fillText('#', 22, 30);
ctx.fillStyle = C.text;
ctx.font = '19px Poppins';
ctx.fillText('ticket-1247', 46, 31);
ctx.fillStyle = '#3b3d44';
ctx.beginPath();
ctx.roundRect(W - 168, 15, 146, 28, 6);
ctx.fill();
icon('lock', W - 148, 29, 16, '#ffb4b4');
ctx.fillStyle = '#ffb4b4';
ctx.font = '14px CairoBlack';
ctx.fillText('روم خاص', W - 132, 30);
y = 58 + 18;

// ---------- message header ----------
const ax = 30;
const av = 42;
try {
  const avatar = await loadImage(join(root, 'assets', 'art', 'bot-avatar.png'));
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax + av / 2, y + av / 2, av / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(avatar, ax, y, av, av);
  ctx.restore();
} catch {
  ctx.fillStyle = C.accent;
  ctx.beginPath();
  ctx.arc(ax + av / 2, y + av / 2, av / 2, 0, Math.PI * 2);
  ctx.fill();
}
ctx.textBaseline = 'middle';
ctx.fillStyle = C.text;
ctx.font = '600 19px Poppins';
ctx.textAlign = 'left';
ctx.fillText('TRY BOT', ax + av + 14, y + 14);
const nameW = ctx.measureText('TRY BOT').width;
ctx.fillStyle = C.primary;
ctx.beginPath();
ctx.roundRect(ax + av + 14 + nameW + 10, y + 2, 44, 22, 5);
ctx.fill();
ctx.fillStyle = '#fff';
ctx.font = '600 13px Poppins';
ctx.fillText('APP', ax + av + 14 + nameW + 16, y + 14);
ctx.fillStyle = C.muted;
ctx.font = '14px CairoBlack';
ctx.fillText('اليوم 5:20 م', ax + av + 14 + nameW + 66, y + 14);
y += av + 12;

// ---------- ticket container ----------
const cx = 24;
const cw = W - 48;
const padX = 20;
const inner = cw - padX * 2;
const containerTop = y;
panel(cx, containerTop, cw, 10, C.accent); // height patched below

let ty = containerTop + 18;
ty = drawRow(
  [
    { label: 'إغلاق التكت', style: 'danger', icon: 'lock' },
    { label: 'إضافة شخص', style: 'primary', icon: 'plus' },
    { label: 'تعديل اسم التكت', style: 'secondary', icon: 'pencil' },
    { label: 'استلام', style: 'success', icon: 'claim' },
    { label: 'ترانسكريبت', style: 'secondary', icon: 'doc' },
  ],
  cx + padX,
  ty,
  inner,
);
ty = drawRow([{ label: 'حذف التكت', style: 'danger', icon: 'trash' }], cx + padX, ty + 10, inner) + 20;

ctx.strokeStyle = C.line;
ctx.lineWidth = 1;
ctx.beginPath();
ctx.moveTo(cx + padX, ty);
ctx.lineTo(cx + cw - padX, ty);
ctx.stroke();
ty += 26;

ctx.textAlign = 'right';
ctx.textBaseline = 'alphabetic';
ctx.fillStyle = C.text;
ctx.font = '26px CairoBlack';
ctx.fillText('تكت رقم 1247', cx + cw - padX, ty);
ty += 30;

ctx.fillStyle = C.soft;
ctx.font = '17px Almarai';
ctx.fillText('لمساعدتك، يرجى ذكر سبب فتح التذكرة وانتظار رد طاقم الدعم الفني.', cx + cw - padX, ty);
ty += 26;
ctx.fillText('يرجى عدم الإزعاج بالمنشن لمساعدتك بشكل أسرع.', cx + cw - padX, ty);
ty += 22;

ctx.strokeStyle = C.line;
ctx.beginPath();
ctx.moveTo(cx + padX, ty);
ctx.lineTo(cx + cw - padX, ty);
ctx.stroke();
ty += 26;
for (const line of ['النوع: دعم فني', 'صاحب التذكرة: @mahmoud', 'المسؤول: لسه محدش استلم', 'الحالة: مفتوحة']) {
  ctx.fillStyle = C.soft;
  ctx.font = '17px Almarai';
  ctx.fillText(line, cx + cw - padX, ty);
  ty += 24;
}

ty += 8;
ctx.strokeStyle = C.line;
ctx.beginPath();
ctx.moveTo(cx + padX, ty);
ctx.lineTo(cx + cw - padX, ty);
ctx.stroke();
ty += 22;
ctx.fillStyle = C.muted;
ctx.font = '14px Almarai';
ctx.fillText('TRY Community', cx + cw - padX, ty);
ty += 18;
rects[0].h = ty - containerTop;
rects[1].h = ty - containerTop;
y = ty + 26;

function caption(text, yy) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.muted;
  ctx.font = '15px CairoBlack';
  ctx.fillText(text, cx, yy);
  return yy + 12;
}

// ---------- add member picker ----------
y = caption('إضافة شخص — قائمة فريق الدعم (تظهر لفريق الدعم)', y + 16);
const c4Top = y;
let c4y = c4Top + 18;
ctx.textAlign = 'right';
ctx.textBaseline = 'alphabetic';
ctx.fillStyle = C.text;
ctx.font = '24px CairoBlack';
ctx.fillText('إضافة شخص للتكت', cx + cw - padX, c4y + 12);
c4y += 40;
ctx.fillStyle = C.soft;
ctx.font = '17px Almarai';
ctx.fillText('القائمة فيها فريق الدعم والإدارة بس. اختار واحد أو أكتر وبيتضافوا للتكت على طول.', cx + cw - padX, c4y);
c4y += 24;
ctx.fillStyle = '#2b2d31';
ctx.beginPath();
ctx.roundRect(cx + padX, c4y, inner, 48, 8);
ctx.fill();
ctx.strokeStyle = '#4e5058';
ctx.lineWidth = 1;
ctx.stroke();
ctx.textAlign = 'right';
ctx.textBaseline = 'middle';
ctx.fillStyle = C.muted;
ctx.font = '17px CairoBlack';
ctx.fillText('اختار من فريق الدعم...', cx + cw - padX - 18, c4y + 25);
ctx.textAlign = 'left';
ctx.font = '16px Poppins';
ctx.fillText('⌄', cx + padX + 16, c4y + 24);
c4y += 48 + 8;
const opts = ['محمود — قائد الفريق', 'سارة — الدعم الفني', 'عمر — مشرف'];
ctx.fillStyle = '#2b2d31';
ctx.beginPath();
ctx.roundRect(cx + padX, c4y, inner, opts.length * 40 + 10, 8);
ctx.fill();
ctx.strokeStyle = '#4e5058';
ctx.stroke();
opts.forEach((label, i) => {
  const oy = c4y + 5 + i * 40;
  if (i === 0) {
    ctx.fillStyle = '#404249';
    ctx.beginPath();
    ctx.roundRect(cx + padX + 5, oy, inner - 10, 36, 6);
    ctx.fill();
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = i === 0 ? C.text : C.soft;
  ctx.font = '17px CairoBlack';
  ctx.fillText(label, cx + cw - padX - 18, oy + 19);
  if (i === 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = C.success;
    ctx.font = 'bold 15px Poppins';
    ctx.fillText('✓', cx + padX + 18, oy + 18);
  }
});
c4y += opts.length * 40 + 10 + 18;
panel(cx, c4Top, cw, c4y - c4Top, C.primary);
y = c4y + 30;

// ---------- delete confirm (ephemeral) ----------
y = caption('رسالة التأكيد قبل الحذف — تظهر لك لوحدك فقط', y + 16);
const c2Top = y;
let c2y = c2Top + 18;
c2y = drawRow(
  [
    { label: 'تأكيد الحذف', style: 'danger', icon: 'trash' },
    { label: 'ترانسكريبت', style: 'secondary', icon: 'doc' },
    { label: 'إلغاء', style: 'secondary', icon: 'x' },
  ],
  cx + padX,
  c2y,
  inner,
);
c2y += 22;
ctx.textAlign = 'right';
ctx.fillStyle = C.text;
ctx.font = '24px CairoBlack';
ctx.fillText('تأكيد حذف التكت', cx + cw - padX, c2y);
c2y += 28;
ctx.fillStyle = C.soft;
ctx.font = '17px Almarai';
ctx.fillText('الروم ticket-1247', cx + cw - padX, c2y);
c2y += 24;
ctx.fillStyle = C.muted;
ctx.fillText('التكت لسه مفتوح. خد «ترانسكريبت» الأول لو محتاج الرسائل، وبعدها أكّد الحذف.', cx + cw - padX, c2y);
c2y += 20;
panel(cx, c2Top, cw, c2y - c2Top, C.danger);
y = c2y + 30;

// ---------- closed ticket row ----------
y = caption('تكت مقفول — صف الأزرار بعد الإغلاق', y + 16);
const c3Top = y;
let c3y = c3Top + 18;
c3y = drawRow(
  [
    { label: 'إعادة فتح', style: 'success', icon: 'unlock' },
    { label: 'ترانسكريبت', style: 'secondary', icon: 'doc' },
    { label: 'حذف التكت', style: 'danger', icon: 'trash' },
  ],
  cx + padX,
  c3y,
  inner,
);
c3y += 18;
panel(cx, c3Top, cw, c3y - c3Top, null);
y = c3y + 34;

// ---------- composite ----------
const out = createCanvas(W, Math.ceil(y));
const o = out.getContext('2d');
o.fillStyle = C.bg;
o.fillRect(0, 0, W, out.height);
for (const r of rects) {
  o.fillStyle = r.color;
  o.beginPath();
  o.roundRect(r.x, r.y, r.w, r.h, r.r);
  o.fill();
}
o.drawImage(scratch, 0, 0);
await writeFile('/downloads/ticket-channel-mockup.png', out.toBuffer('image/png'));
console.log('mockup written', W, out.height);
