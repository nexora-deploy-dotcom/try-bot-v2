/**
 * Titled banners: dark artwork + Arabic title drawn by Skia (scripts/make-banners.mjs).
 * Systems attach them to their panels so every card in the server carries its name.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AttachmentBuilder } from 'discord.js';
import { log } from './logger.js';
import { config } from '../config.js';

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

/**
 * Media url for a banner. Components v2 silently drops files that ride along on the
 * same message, so banners are served by the bot's own web app (/art) instead of
 * being uploaded as attachments — the picture always lands.
 */
export function bannerAttachment(kind) {
  if (!readBanner(kind)) return null;
  return { url: `${config.publicUrl}/art/banner-${kind}.jpg`, file: null };
}
