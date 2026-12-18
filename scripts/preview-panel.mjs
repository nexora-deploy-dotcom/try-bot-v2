/**
 * Renders a faithful-enough preview of the ticket panel as Discord will show it,
 * so the design can be reviewed before the bot is live.
 * Output: /downloads/panel-preview.png
 */
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const fontDir = join(root, 'assets', 'fonts');
for (const [f, fam] of [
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

const W = 760;
const H = 1010;
const canvas = createCanvas(W, H);
const ctx = canvas.getContext('2d');

// discord dark chat background
ctx.fillStyle = '#313338';
ctx.fillRect(0, 0, W, H);

// ---- message header
const ax = 92;
const ay = 78;
ctx.beginPath();
ctx.arc(56, ay, 24, 0, Math.PI * 2);
ctx.fillStyle = '#1e6bf1';
ctx.fill();
ctx.fillStyle = '#fff';
ctx.font = 'bold 22px Poppins';
ctx.textAlign = 'center';
ctx.textBaseline = 'middle';
ctx.fillText('TRY', 56, ay + 1);

ctx.textAlign = 'left';
ctx.textBaseline = 'alphabetic';
ctx.fillStyle = '#f2f3f5';
ctx.font = '600 20px Poppins';
ctx.fillText('TRY BOT', ax, ay + 2);
const nameW = ctx.measureText('TRY BOT').width;
ctx.fillStyle = '#5865f2';
ctx.beginPath();
ctx.roundRect(ax + nameW + 10, ay - 12, 46, 24, 5);
ctx.fill();
ctx.fillStyle = '#fff';
ctx.font = '600 14px Poppins';
ctx.fillText('APP', ax + nameW + 16, ay + 4);
ctx.fillStyle = '#949ba4';
ctx.font = '14px Poppins';
ctx.fillText('اليوم في 5:20 م', ax + nameW + 70, ay + 2);

// ---- components v2 container
const cx = 88;
const cy = 110;
const cw = W - 88 - 26;
const ch = 840;

// container background + left accent
ctx.fillStyle = '#232428';
ctx.beginPath();
ctx.roundRect(cx, cy, cw, ch, 10);
ctx.fill();
ctx.fillStyle = '#1e6bf1';
ctx.beginPath();
ctx.roundRect(cx, cy, 6, ch, 3);
ctx.fill();

const padX = 26;
const right = cx + cw - padX;

// banner image (carries the section title)
const banner = await loadImage(join(root, 'assets', 'art', 'banner-ticket.jpg'));
const bw = cw - padX * 2;
const bh = Math.round((banner.height / banner.width) * bw);
ctx.save();
ctx.beginPath();
ctx.roundRect(cx + padX, cy + 34, bw, bh, 8);
ctx.clip();
ctx.drawImage(banner, cx + padX, cy + 34, bw, bh);
ctx.restore();

// sub line
let y = cy + 34 + bh + 48;
ctx.textAlign = 'right';
ctx.fillStyle = '#f2f3f5';
ctx.font = 'bold 22px Almarai';
ctx.fillText('هنا تذكرة الدعم الفني لمساعدتك', right, y);
y += 30;
ctx.fillStyle = '#949ba4';
ctx.font = '17px Almarai';
ctx.fillText('فريق الدعم جاهز يساعدك في أسرع وقت 🎧', right, y);

// divider
y += 26;
ctx.strokeStyle = '#3f4147';
ctx.lineWidth = 1;
ctx.beginPath();
ctx.moveTo(cx + padX, y);
ctx.lineTo(right, y);
ctx.stroke();

// hint
y += 34;
ctx.fillStyle = '#dbdee1';
ctx.font = '18px Almarai';
ctx.fillText('يرجى اختيار القسم المناسب لمساعدتك بأفضل شكل 👇', right, y);

// select menu
y += 22;
const sh = 52;
ctx.fillStyle = '#2b2d31';
ctx.beginPath();
ctx.roundRect(cx + padX, y, bw, sh, 8);
ctx.fill();
ctx.strokeStyle = '#4e5058';
ctx.stroke();
ctx.fillStyle = '#b5bac1';
ctx.font = '17px Almarai';
ctx.fillText('اختر نوع التكت...', right - 18, y + 33);
ctx.fillStyle = '#b5bac1';
ctx.textAlign = 'left';
ctx.font = '14px Poppins';
ctx.fillText('⌄', cx + padX + 18, y + 33);

// button row
y += sh + 20;
ctx.textAlign = 'center';
ctx.fillStyle = '#4e5058';
ctx.beginPath();
ctx.roundRect(right - 128, y, 128, 40, 6);
ctx.fill();
ctx.fillStyle = '#fff';
ctx.font = '600 17px Almarai';
ctx.fillText('القوانين', right - 64, y + 26);

// footer
y += 62;
ctx.textAlign = 'right';
ctx.fillStyle = '#949ba4';
ctx.font = '14px Almarai';
ctx.fillText('TRY Community', right, y);

await writeFile('/downloads/panel-preview.png', canvas.toBuffer('image/png'));
console.log('preview written');
