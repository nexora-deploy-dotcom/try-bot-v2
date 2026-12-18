/**
 * Card artwork engine. Every card is drawn locally with Skia (@napi-rs/canvas),
 * so no external image service is needed and hosting stays free.
 */
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const fontDir = join(here, '..', '..', 'assets', 'fonts');

let fontsReady = false;
export function registerFonts() {
  if (fontsReady) return;
  const files = [
    ['Almarai-Regular.ttf', 'Almarai'],
    ['Almarai-Bold.ttf', 'Almarai'],
    ['Almarai-ExtraBold.ttf', 'Almarai'],
    ['Poppins-Regular.ttf', 'Poppins'],
    ['Poppins-SemiBold.ttf', 'Poppins'],
    ['Poppins-Bold.ttf', 'Poppins'],
  ];
  for (const [file, family] of files) {
    try {
      GlobalFonts.registerFromPath(join(fontDir, file), family);
    } catch {
      /* a missing font must never break a card */
    }
  }
  fontsReady = true;
}

const PALETTE = {
  navy: '#050d1f',
  deep: '#0a1c3d',
  blue: '#1e6bf1',
  sky: '#3d8bfd',
  white: '#ffffff',
  muted: '#9fb3d1',
};

const artDir = join(here, '..', '..', 'assets', 'art');
const artCache = new Map();

async function art(name) {
  if (artCache.has(name)) return artCache.get(name);
  try {
    const img = await loadImage(join(artDir, name));
    artCache.set(name, img);
    return img;
  } catch {
    artCache.set(name, null);
    return null;
  }
}

async function backdrop(ctx, w, h, accent = PALETTE.blue, artName = null) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, PALETTE.navy);
  g.addColorStop(0.55, PALETTE.deep);
  g.addColorStop(1, '#0d2a5c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // generated artwork underneath, cropped to cover
  if (artName) {
    const img = await art(artName);
    if (img) {
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
      const shade = ctx.createLinearGradient(0, 0, w, 0);
      shade.addColorStop(0, 'rgba(5,13,31,0.35)');
      shade.addColorStop(0.45, 'rgba(5,13,31,0.72)');
      shade.addColorStop(1, 'rgba(5,13,31,0.86)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // soft glow
  const glow = ctx.createRadialGradient(w * 0.18, h * 0.5, 10, w * 0.18, h * 0.5, h * 0.95);
  glow.addColorStop(0, `${accent}55`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // dotted texture
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let x = 24; x < w; x += 34) {
    for (let y = 24; y < h; y += 34) {
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // accent strip
  const bar = ctx.createLinearGradient(0, 0, w, 0);
  bar.addColorStop(0, accent);
  bar.addColorStop(1, '#7fb2ff');
  ctx.fillStyle = bar;
  ctx.fillRect(0, h - 8, w, 8);
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Canvas has no emoji font: strip pictographs so they never render as boxes. */
function plain(text) {
  return String(text ?? '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function avatarCircle(ctx, url, cx, cy, radius, ringColor = PALETTE.blue) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
  const ring = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  ring.addColorStop(0, ringColor);
  ring.addColorStop(1, '#8fc0ff');
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  try {
    const img = await loadImage(url);
    ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
  } catch {
    ctx.fillStyle = '#17335f';
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = PALETTE.white;
    ctx.font = `bold ${Math.round(radius * 0.9)}px Almarai`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy);
  }
  ctx.restore();
}

/** Greedy wrap that works for Arabic and Latin alike. */
function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitFont(ctx, text, family, weight, maxSize, minSize, maxWidth) {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

/** Welcome / goodbye card. */
export async function memberCard({
  avatarUrl,
  name,
  subtitle,
  serverName = 'TRY Community',
  kind = 'welcome',
  memberCount,
  accent = PALETTE.blue,
}) {
  registerFonts();
  const w = 1024;
  const h = 400;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  await backdrop(ctx, w, h, kind === 'leave' ? '#6b7a90' : accent, 'welcome-bg.jpg');

  await avatarCircle(ctx, avatarUrl, 210, h / 2, 120, kind === 'leave' ? '#6b7a90' : accent);

  const right = w - 64;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = PALETTE.sky;
  ctx.font = 'bold 26px Almarai';
  ctx.fillText(plain(serverName), right, 96);

  const nameSize = fitFont(ctx, plain(name), 'Almarai', 'bold', 62, 28, 560);
  ctx.fillStyle = PALETTE.white;
  ctx.font = `bold ${nameSize}px Almarai`;
  ctx.fillText(plain(name), right, 186);

  ctx.fillStyle = PALETTE.muted;
  ctx.font = '30px Almarai';
  ctx.fillText(plain(subtitle), right, 244);

  if (memberCount !== undefined) {
    const label = `العضو رقم ${Number(memberCount).toLocaleString('en-US')}`;
    ctx.font = 'bold 26px Almarai';
    const tw = ctx.measureText(label).width + 44;
    const bx = right - tw;
    const by = 282;
    ctx.fillStyle = 'rgba(30,107,241,0.22)';
    roundedRect(ctx, bx, by, tw, 52, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,170,255,0.55)';
    ctx.lineWidth = 2;
    roundedRect(ctx, bx, by, tw, 52, 26);
    ctx.stroke();
    ctx.fillStyle = '#cfe2ff';
    ctx.fillText(label, right - 22, by + 36);
  }

  ctx.fillStyle = 'rgba(159,179,209,0.8)';
  ctx.font = '20px Poppins';
  ctx.fillText('TRY COMMUNITY', right, h - 26);

  return canvas.toBuffer('image/png');
}

/** Quote card: text, author, source. */
export async function quoteCard({ text, author, source, accent = PALETTE.blue }) {
  registerFonts();
  const w = 1080;
  const h = 1080;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  await backdrop(ctx, w, h, accent, 'quote-bg.jpg');

  // frame
  ctx.strokeStyle = 'rgba(120,170,255,0.35)';
  ctx.lineWidth = 3;
  roundedRect(ctx, 40, 40, w - 80, h - 80, 32);
  ctx.stroke();

  // quote mark
  ctx.fillStyle = 'rgba(61,139,253,0.35)';
  ctx.font = 'bold 220px Poppins';
  ctx.textAlign = 'right';
  ctx.fillText('”', w - 110, 280);

  const maxWidth = w - 200;
  let size = 54;
  let lines = [];
  do {
    ctx.font = `${size}px Almarai`;
    lines = wrap(ctx, plain(text), maxWidth);
    size -= 2;
  } while (lines.length * (size + 18) > 620 && size > 24);

  const lineHeight = size + 18;
  let y = Math.max(360, h / 2 - (lines.length * lineHeight) / 2);
  ctx.fillStyle = PALETTE.white;
  ctx.textAlign = 'right';
  for (const line of lines) {
    ctx.fillText(line, w - 100, y);
    y += lineHeight;
  }

  if (author) {
    ctx.fillStyle = PALETTE.sky;
    ctx.font = 'bold 36px Almarai';
    ctx.fillText(`— ${plain(author)}`, w - 100, Math.min(h - 150, y + 60));
  }
  if (source) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '24px Almarai';
    ctx.fillText(plain(source), w - 100, Math.min(h - 100, y + 108));
  }

  ctx.fillStyle = 'rgba(159,179,209,0.85)';
  ctx.font = '20px Poppins';
  ctx.textAlign = 'left';
  ctx.fillText('TRY COMMUNITY', 100, h - 60);

  return canvas.toBuffer('image/png');
}

/** Level / rank card. */
export async function rankCard({ avatarUrl, name, level, xp, xpNeeded, rank, messages, accent = PALETTE.blue }) {
  registerFonts();
  const w = 1024;
  const h = 320;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  await backdrop(ctx, w, h, accent, 'welcome-bg.jpg');
  await avatarCircle(ctx, avatarUrl, 170, h / 2, 96, accent);

  const right = w - 64;
  ctx.textAlign = 'right';
  const nameSize = fitFont(ctx, plain(name), 'Almarai', 'bold', 48, 24, 520);
  ctx.fillStyle = PALETTE.white;
  ctx.font = `bold ${nameSize}px Almarai`;
  ctx.fillText(plain(name), right, 96);

  ctx.fillStyle = PALETTE.muted;
  ctx.font = '26px Almarai';
  ctx.fillText(`الرسايل: ${Number(messages ?? 0).toLocaleString('en-US')}`, right, 140);

  // level badge
  const label = `المستوى ${level}`;
  ctx.font = 'bold 28px Almarai';
  const tw = ctx.measureText(label).width + 40;
  ctx.fillStyle = 'rgba(30,107,241,0.25)';
  roundedRect(ctx, right - tw, 160, tw, 54, 27);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,170,255,0.6)';
  ctx.lineWidth = 2;
  roundedRect(ctx, right - tw, 160, tw, 54, 27);
  ctx.stroke();
  ctx.fillStyle = '#cfe2ff';
  ctx.fillText(label, right - 20, 196);

  // xp bar
  const barX = 300;
  const barW = right - barX - 150;
  const barY = 246;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundedRect(ctx, barX, barY, barW, 22, 11);
  ctx.fill();
  const ratio = xpNeeded > 0 ? Math.min(1, xp / xpNeeded) : 0;
  const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  grad.addColorStop(0, accent);
  grad.addColorStop(1, '#8fc0ff');
  ctx.fillStyle = grad;
  roundedRect(ctx, barX, barY, Math.max(22, barW * ratio), 22, 11);
  ctx.fill();

  ctx.fillStyle = PALETTE.muted;
  ctx.font = '22px Poppins';
  ctx.textAlign = 'left';
  ctx.fillText(`${xp.toLocaleString('en-US')} / ${xpNeeded.toLocaleString('en-US')} XP`, barX, barY + 56);

  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.sky;
  ctx.font = 'bold 24px Poppins';
  ctx.fillText(`#${rank}`, right, barY + 56);

  return canvas.toBuffer('image/png');
}
