import { one, query } from './pool.js';
import { defaultGuildConfig } from '../core/brand.js';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function deepMerge(base, patch) {
  if (!isPlainObject(patch)) return patch === undefined ? base : patch;
  const out = Array.isArray(base) ? [...base] : { ...(isPlainObject(base) ? base : {}) };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? deepMerge(out[k], v) : v;
  }
  return out;
}

export async function ensureGuild(guild) {
  await query(
    `INSERT INTO guilds (id, name, icon, owner_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, left_at = NULL`,
    [guild.id, guild.name, guild.iconURL?.() ?? null, guild.ownerId],
  );
}

const cache = new Map(); // guildId -> Map(key -> {value, at})
const TTL = 30_000;

/** Full settings for a guild: defaults deep-merged with every stored override. */
export async function getSettings(guildId) {
  const hit = cache.get(guildId);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const rows = await query('SELECT key, value FROM guild_config WHERE guild_id = $1', [guildId]);
  let value = structuredClone(defaultGuildConfig);
  for (const r of rows.rows) value = deepMerge(value, { [r.key]: r.value });
  cache.set(guildId, { value, at: Date.now() });
  return value;
}

export async function getSection(guildId, key) {
  const settings = await getSettings(guildId);
  return settings[key] ?? {};
}

export async function setSection(guildId, key, patch) {
  const current = await getSection(guildId, key);
  const value = deepMerge(current, patch);
  await query(
    `INSERT INTO guild_config (guild_id, key, value, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (guild_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [guildId, key, JSON.stringify(value)],
  );
  cache.delete(guildId);
  return value;
}

export async function replaceSection(guildId, key, value) {
  await query(
    `INSERT INTO guild_config (guild_id, key, value, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (guild_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [guildId, key, JSON.stringify(value)],
  );
  cache.delete(guildId);
  return value;
}

export function invalidate(guildId) {
  cache.delete(guildId);
}

export async function allGuildIds() {
  const rows = await query('SELECT id FROM guilds WHERE left_at IS NULL');
  return rows.rows.map((r) => r.id);
}

export async function getKey(guildId, key, fallback = null) {
  const row = await one('SELECT value FROM guild_config WHERE guild_id = $1 AND key = $2', [guildId, key]);
  return row ? row.value : fallback;
}
