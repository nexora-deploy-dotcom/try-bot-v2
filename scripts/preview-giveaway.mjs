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

// ---------- icons ----------
function icon(kind, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'gift') {
    ctx.beginPath();
    ctx.roundRect(cx - s * 0.34, cy - s * 0.1, s * 0.68, s * 0.44, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(cx - s * 0.4, cy - s * 0.28, s * 0.8, s * 0.17, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.28);
    ctx.lineTo(cx, cy + s * 0.34);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - s * 0.14, cy - s * 0.38, s * 0.13, Math.PI * 0.15, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + s * 0.14, cy - s * 0.38, s * 0.13, Math.PI * 1.5, Math.PI * 0.85);
    ctx.stroke();
  } else if (kind === 'people') {
    ctx.beginPath();
    ctx.arc(cx - s * 0.16, cy - s * 0.14, s * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + s * 0.18, cy - s * 0.1, s * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - s * 0.16, cy + s * 0.34, s * 0.28, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + s * 0.2, cy + s * 0.36, s * 0.22, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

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
    ctx.fillStyle = b.style === 'muted' ? C.disabledBg : STYLE_BG[b.style];
    ctx.beginPath();
    ctx.roundRect(bx, y, w, height, 8);
    ctx.fill();
    const textColor = b.style === 'muted' ? '#9aa0a6' : '#ffffff';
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
ctx.font = '20px CairoBlack';
ctx.fillText('هدايا', 46, 31);
y = 58 + 18;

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
ctx.fillText('اليوم 1:15 ص', ax + av + 14 + nameW + 66, y + 14);
y += av + 12;

// ---------- giveaway card ----------
const cx = 24;
const cw = W - 48;
const padX = 20;
const inner = cw - padX * 2;
const top = y;
let ty = top + 22;

ctx.textAlign = 'right';
ctx.textBaseline = 'alphabetic';
ctx.fillStyle = C.text;
ctx.font = '27px CairoBlack';
ctx.fillText('10x Nitro', cx + cw - padX, ty);
ty += 30;
ctx.fillStyle = C.soft;
ctx.font = '17px Almarai';
ctx.fillText('دوس «شارك» عشان تدخل السحب.', cx + cw - padX, ty);
ty += 24;

ctx.strokeStyle = C.line;
ctx.lineWidth = 1;
ctx.beginPath();
ctx.moveTo(cx + padX, ty);
ctx.lineTo(cx + cw - padX, ty);
ctx.stroke();
ty += 26;

const lines = [
  'بواسطة: @Ron 3nab',
  'بينتهي: بعد ساعتين',
  'الفايزين: 10',
  'الشروط: اعزم 1 صاحب (دعوة متأكدة)',
  'ضمانات: حساب أقدم من 7 يوم • في السيرفر 60 دقيقة+',
  'شرط العدد: السحب بيتم لما نوصل 20 عضو (دلوقتي 31)',
  'المشاركين: 44',
];
for (const line of lines) {
  ctx.font = '17px Almarai';
  ctx.textAlign = 'right';
  ctx.fillStyle = C.soft;
  ctx.fillText(line, cx + cw - padX, ty);
  ty += 25;
}

ty += 12;
ty = drawRow(
  [
    { label: 'شارك (44)', style: 'primary', icon: 'gift' },
    { label: 'المشاركين', style: 'secondary', icon: 'people' },
  ],
  cx + padX,
  ty,
  inner,
);
ty += 22;
ctx.textAlign = 'right';
ctx.fillStyle = C.muted;
ctx.font = '14px Almarai';
ctx.fillText('TRY Community', cx + cw - padX, ty);
ty += 18;
panel(cx, top, cw, ty - top, C.accent);
y = ty + 30;

function caption(t, yy) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.muted;
  ctx.font = '15px CairoBlack';
  ctx.fillText(t, cx, yy);
  return yy + 12;
}

// ---------- winners announcement ----------
y = caption('رسالة الفايزين بعد السحب', y + 16);
const w1 = y;
let wy = w1 + 20;
ctx.textAlign = 'right';
ctx.fillStyle = C.text;
ctx.font = '26px CairoBlack';
ctx.fillText('خلص السحب', cx + cw - padX, wy);
wy += 30;
ctx.fillStyle = C.soft;
ctx.font = '17px Almarai';
ctx.fillText('الجائزة: 10x Nitro', cx + cw - padX, wy);
wy += 26;
ctx.fillText('الفايزين: @maro.sc • @user2 • @user3', cx + cw - padX, wy);
wy += 26;
ctx.fillText('مبروك! اتفتح لكل فايز تكت تسليم في التذاكر.', cx + cw - padX, wy);
wy += 22;
panel(cx, w1, cw, wy - w1, C.success);
y = wy + 30;

// ---------- delivery ticket note ----------
y = caption('تكت التسليم لكل فايز (ticket-0002)', y + 16);
const w2 = y;
let wy2 = w2 + 20;
ctx.textAlign = 'right';
ctx.fillStyle = C.text;
ctx.font = '24px CairoBlack';
ctx.fillText('تسليم جائزة', cx + cw - padX, wy2);
wy2 += 28;
ctx.fillStyle = C.soft;
ctx.font = '17px Almarai';
ctx.fillText('@winner مبروك! كسبت 10x Nitro في السحب.', cx + cw - padX, wy2);
wy2 += 24;
ctx.fillText('@owner هيتواصل معاك هنا للتسليم.', cx + cw - padX, wy2);
wy2 += 20;
panel(cx, w2, cw, wy2 - w2, C.success);
y = wy2 + 34;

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
await writeFile('/downloads/giveaway-mockup.png', out.toBuffer('image/png'));
console.log('giveaway mockup written', W, out.height);
