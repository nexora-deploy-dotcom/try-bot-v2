import { one, query, tx } from './pool.js';

/** Next case number for a guild, inside the caller's transaction. */
async function nextNumber(client, guildId) {
  const res = await client.query(
    'SELECT COALESCE(MAX(case_number), 0) + 1 AS n FROM cases WHERE guild_id = $1',
    [guildId],
  );
  return res.rows[0].n;
}

export async function createCase({ guildId, type, userId, modId, reason, durationMs = null, expiresAt = null }) {
  return tx(async (client) => {
    const number = await nextNumber(client, guildId);
    const res = await client.query(
      `INSERT INTO cases (guild_id, case_number, type, user_id, mod_id, reason, duration_ms, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [guildId, number, type, userId, modId, reason, durationMs, expiresAt],
    );
    return res.rows[0];
  });
}

export async function listCases(guildId, userId, limit = 10) {
  const res = await query(
    'SELECT * FROM cases WHERE guild_id = $1 AND user_id = $2 ORDER BY case_number DESC LIMIT $3',
    [guildId, userId, limit],
  );
  return res.rows;
}

export async function getCase(guildId, caseNumber) {
  return one('SELECT * FROM cases WHERE guild_id = $1 AND case_number = $2', [guildId, caseNumber]);
}

export async function deactivateCase(id) {
  await query('UPDATE cases SET active = false WHERE id = $1', [id]);
}

export async function countActiveWarns(guildId, userId) {
  const row = await one(
    "SELECT count(*)::int AS n FROM cases WHERE guild_id=$1 AND user_id=$2 AND type='warn' AND active",
    [guildId, userId],
  );
  return row?.n ?? 0;
}

export async function expiredTimeouts() {
  const res = await query(
    "SELECT * FROM cases WHERE type='timeout' AND active AND expires_at IS NOT NULL AND expires_at < now()",
  );
  return res.rows;
}
