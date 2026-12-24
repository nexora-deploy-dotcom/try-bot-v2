/**
 * Welcome card compositor.
 *
 * A designed 1600x900 template carries the artwork, the circular avatar frame and
 * the empty slots. This module drops the joining member's avatar into the circle and
 * draws their display name and member number in the slots. The geometry lives in
 * assets/art/welcome-layout.json so a new template only needs a new json, not code.
 */
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const artDir = join(here, '..', '..', 'assets', 'art');
const fontDir = join(here, '..', '..', 'assets', 'fonts');

let fontsReady = false;
function fonts() {
  if (fontsReady) return;
  for (const [f, fam] of [
    ['Almarai-Regular.ttf', 'Almarai'],
    ['Almarai-Bold.ttf', 'Almarai'],
    ['Almarai-ExtraBold.ttf', 'Almarai'],
    ['Poppins-SemiBold.ttf', 'Poppins'],
    // Cairo Black (static 900): the exact cut used for the plate's own Arabic title
    ['Cairo-Black.ttf', 'CairoBlack'],
    ['Inter-Bold.ttf', 'Inter'],
  ]) {
    try {
      GlobalFonts.registerFromPath(join(fontDir, f), fam);
    } catch {
      /* ignore */
    }
  }
  fontsReady = true;
}

export const DEFAULT_LAYOUT = {
  template: 'welcome-card.png',
  avatar: { cx: 1230, cy: 450, r: 190, ringWidth: 10, ringColor: '#3d8bfd' },
  name: { x: 660, y: 400, maxWidth: 760, size: 92, weight: 'bold', family: 'Almarai', color: '#ffffff', align: 'right' },
  number: { x: 660, y: 500, size: 46, weight: 'regular', family: 'Almarai', color: '#cfe2ff', align: 'right', text: 'العضو رقم {count}' },
  handle: { x: 660, y: 566, size: 34, weight: 'regular', family: 'Almarai', color: '#9fb3d1', align: 'right', text: '@{tag}' },
};

const FARYAL_GUILD = /faryal|فاريال/i;

async function readLayout(file) {
  const raw = await readFile(join(artDir, file), 'utf8');
  const custom = JSON.parse(raw);
  return { ...DEFAULT_LAYOUT, ...custom, avatar: { ...DEFAULT_LAYOUT.avatar, ...(custom.avatar ?? {}) } };
}

async function loadLayout(guild) {
  // A guild with its own designed plate gets its own layout file; anything else
  // falls back to the default plate, then to the built-in defaults.
  if (guild && FARYAL_GUILD.test(guild.name ?? '')) {
    try {
      return await readLayout('faryal-layout.json');
    } catch {
      /* fall through to the default plate */
    }
  }
  try {
    return await readLayout('welcome-layout.json');
  } catch {
    return DEFAULT_LAYOUT;
  }
}

const cssWeight = (w) => (w === 'bold' ? '700' : w === 'regular' || !w ? '400' : String(w));

function fit(ctx, text, { family, weight, size }, maxWidth) {
  let s = size;
  while (s > 18) {
    ctx.font = `${cssWeight(weight)} ${s}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    s -= 2;
  }
  return s;
}

/**
 * @param {object} o
 * @param {string} o.avatarUrl  file path or https url
 * @param {string} o.name       display name
 * @param {string} [o.tag]      username
 * @param {number} [o.memberCount]
 */
export async function welcomeCard({ avatarUrl, name, tag, memberCount, guild }) {
  fonts();
  const layout = await loadLayout(guild);
  const template = await loadImage(join(artDir, layout.template));
  const canvas = createCanvas(template.width, template.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(template, 0, 0);

  // avatar inside the circular frame
  const { cx, cy, r, ringWidth, ringColor } = layout.avatar;
  try {
    const img = await loadImage(avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    // cover-crop the avatar so it fills the circle
    const scale = Math.max((r * 2) / img.width, (r * 2) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
  } catch {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#12294f';
    ctx.fill();
    ctx.restore();
  }
  if (ringWidth) {
    ctx.beginPath();
    ctx.arc(cx, cy, r + ringWidth / 2, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = ringWidth;
    ctx.stroke();
  }

  // text slots
  const drawSlot = (slot, text) => {
    if (!slot || !text) return;
    ctx.save();
    ctx.textAlign = slot.align ?? 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = slot.color;
    if (slot.shadow !== false) {
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 3;
    }
    const size = fit(ctx, text, slot, slot.maxWidth ?? 760);
    ctx.font = `${cssWeight(slot.weight)} ${size}px ${slot.family ?? 'Almarai'}`;
    ctx.fillText(text, slot.x, slot.y);
    ctx.restore();
  };

  if (layout.mode === 'faryal') {
    // Designed plate with the name and the member count in separate slots:
    // the display name in the plate's green, the member number centred in the badge.
    const n = layout.name;
    const c = layout.count ?? {};
    const arabicName = /[\u0600-\u06FF]/.test(name);
    const track = n.tracking ?? 0;
    const family = arabicName ? 'Almarai' : (n.family ?? 'Inter');
    const weight = arabicName ? '700' : (n.weight ?? 700);
    const nameWidth = (size) => {
      ctx.font = `${weight} ${size}px ${family}`;
      if (arabicName) return ctx.measureText(name).width;
      let w = 0;
      for (const ch of name) w += ctx.measureText(ch).width + track;
      return Math.max(0, w - track);
    };
    let size = n.size ?? 58;
    while (nameWidth(size) > (n.maxWidth ?? 408) && size > 24) size -= 2;
    ctx.save();
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = n.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (arabicName) {
      ctx.fillText(name, n.x, n.y);
    } else {
      let x = n.x;
      for (const ch of name) {
        ctx.fillText(ch, x, n.y);
        x += ctx.measureText(ch).width + track;
      }
    }
    ctx.restore();

    const countText = Number(memberCount ?? 0).toLocaleString('en-US');
    let csize = c.size ?? 78;
    const countWidth = (s2) => {
      ctx.font = `700 ${s2}px Inter`;
      return ctx.measureText(countText).width;
    };
    while (countWidth(csize) > (c.maxWidth ?? 190) && csize > 30) csize -= 2;
    ctx.save();
    ctx.font = `700 ${csize}px Inter`;
    const tw = ctx.measureText(countText).width;
    const baseline = c.y ?? 846;
    const grad = ctx.createLinearGradient(0, baseline - csize * 0.73, 0, baseline);
    grad.addColorStop(0, c.top ?? '#F7F8F9');
    grad.addColorStop(1, c.bottom ?? '#B0B4B6');
    ctx.fillStyle = grad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(countText, (c.x ?? 861) - tw / 2, baseline);
    ctx.restore();
    return canvas.toBuffer('image/png');
  }

  if (layout.mode === 'plate') {
    // Designed plate: name at the left, member number placed right after it,
    // and the thin rule under them extended when the name runs long.
    const n = layout.name;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 3;
    let size = n.size;
    ctx.font = `${cssWeight(n.weight)} ${size}px ${n.family}`;
    while (ctx.measureText(name).width > n.maxWidth && size > 24) {
      size -= 2;
      ctx.font = `${cssWeight(n.weight)} ${size}px ${n.family}`;
    }
    const nameWidth = ctx.measureText(name).width;
    ctx.fillStyle = n.color;
    ctx.fillText(name, n.x, n.y);
    ctx.restore();

    const num = layout.number;
    const numberText = `العضو رقم ${Number(memberCount ?? 0).toLocaleString('en-US')}`;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `${cssWeight(num.weight)} ${num.size}px ${num.family}`;
    ctx.fillStyle = num.color;
    ctx.fillText(numberText, n.x + nameWidth + num.gap, num.y);
    ctx.restore();

    const rule = layout.rule;
    const end = nameWidth > rule.wideAfter ? n.x + nameWidth + rule.wideEnd : rule.minEnd;
    ctx.fillStyle = rule.color;
    ctx.fillRect(rule.x, rule.y, end - rule.x, rule.height);
  } else {
    drawSlot(layout.name, name);
    drawSlot(layout.number, (layout.number?.text ?? 'العضو رقم {count}').replace('{count}', String(memberCount ?? '')));
    drawSlot(layout.handle, (layout.handle?.text ?? '@{tag}').replace('{tag}', tag ?? ''));
  }

  return canvas.toBuffer('image/png');
}
