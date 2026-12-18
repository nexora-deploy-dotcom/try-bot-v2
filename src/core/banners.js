/**
 * Titled banners: dark artwork + Arabic title drawn by Skia (scripts/make-banners.mjs).
 * Systems attach them to their panels so every card in the server carries its name.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AttachmentBuilder } from 'discord.js';
import { log } from './logger.js';

const artDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'art');
const buffers = new Map();

function readBanner(kind) {
  if (buffers.has(kind)) return buffers.get(kind);
  try {
    const buf = readFileSync(join(artDir, `banner-${kind}.jpg`));
    buffers.set(kind, buf);
    return buf;
  } catch {
    log.warn(`banner-${kind}.jpg missing`);
    buffers.set(kind, null);
    return null;
  }
}

export function bannerKindExists(kind) {
  return Boolean(readBanner(kind));
}

/** Fresh attachment (a sent attachment can't be reused) plus the media url to reference it. */
export function bannerAttachment(kind) {
  const buf = readBanner(kind);
  if (!buf) return null;
  return {
    file: new AttachmentBuilder(buf, { name: `banner-${kind}.jpg` }),
    url: `attachment://banner-${kind}.jpg`,
  };
}
