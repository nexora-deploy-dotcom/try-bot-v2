import { config as loadEnv } from 'node:process';

loadEnv; // env comes from Render / local .env loader below

// Minimal .env loader (no dependency). Render injects real environment variables.
import { readFileSync } from 'node:fs';
try {
  const raw = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  for (const line of raw.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
} catch {
  /* no .env file: fine */
}

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const config = {
  discordToken: process.env.DISCORD_TOKEN ?? '',
  clientId: process.env.CLIENT_ID ?? '',
  clientSecret: process.env.CLIENT_SECRET ?? '',
  databaseUrl: process.env.DATABASE_URL ?? '',
  guildId: process.env.GUILD_ID ?? '',
  publicUrl: (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:3000').replace(/\/$/, ''),
  // Art is served from a CDN over the repo, so panels keep their images even when
  // the free host is asleep or moves.
  artBaseUrl: (process.env.ART_BASE_URL || 'https://cdn.jsdelivr.net/gh/nexora-deploy-dotcom/try-bot-v2@main/assets/art').replace(/\/$/, ''),
  port: num(process.env.PORT, 3000),
  keepAliveMinutes: num(process.env.KEEPALIVE_MINUTES, 5),
  ai: {
    apiKey: process.env.GROQ_API_KEY ?? '',
    model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    dailyLimit: num(process.env.AI_DAILY_LIMIT, 40),
  },
  timezone: process.env.TZ_DISPLAY || 'Africa/Cairo',
  isProd: process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER),
};

export function assertConfig() {
  const missing = [];
  if (!config.discordToken) missing.push('DISCORD_TOKEN');
  if (!config.databaseUrl) missing.push('DATABASE_URL');
  if (!config.clientId) missing.push('CLIENT_ID');
  if (!config.clientSecret) missing.push('CLIENT_SECRET');
  if (missing.length) {
    throw new Error(`missing required environment variables: ${missing.join(', ')}`);
  }
}
