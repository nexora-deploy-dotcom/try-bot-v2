import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readdir, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const dir = new URL('../assets/art/', import.meta.url).pathname;
const plan = {
  'try-welcome-bg.png': { width: 1400, jpeg: 88, out: 'welcome-bg.jpg' },
  'try-quote-bg.png': { width: 1200, jpeg: 88, out: 'quote-bg.jpg' },
  'try-icon.png': { width: 1024, png: true, out: 'icon.png' },
  'try-banner.png': { width: 1400, jpeg: 90, out: 'banner.jpg' },
  'try-islamic.png': { width: 900, jpeg: 85, out: 'islamic-bg.jpg' },
  'try-bot-avatar.png': { width: 1024, png: true, out: 'bot-avatar.png' },
};

for (const [file, cfg] of Object.entries(plan)) {
  try {
    const img = await loadImage(join(dir, file));
    const ratio = cfg.width / img.width;
    const w = cfg.width;
    const h = Math.round(img.height * ratio);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const buf = cfg.png ? canvas.toBuffer('image/png') : canvas.toBuffer('image/jpeg', cfg.jpeg);
    await writeFile(join(dir, cfg.out), buf);
    const before = (await stat(join(dir, file))).size;
    console.log(`${file} ${(before / 1024).toFixed(0)}KB -> ${cfg.out} ${(buf.length / 1024).toFixed(0)}KB (${w}x${h})`);
  } catch (err) {
    console.log(`skip ${file}: ${err.message}`);
  }
}
