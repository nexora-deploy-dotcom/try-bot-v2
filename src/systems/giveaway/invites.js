/**
 * Invite attribution for the giveaway invite requirement.
 *
 * Uses counts, not a join list: every invite code's `uses` is snapshotted in the
 * database, and a join is credited to whichever code went up by one. Credit is
 * only counted while the invited account is still in the server and is old enough
 * to look real, and because a row is keyed by (guild, invitee) a leave-and-rejoin
 * restores the same single credit instead of adding a second one.
 */
import { many, one, query } from '../../db/pool.js';
import { log } from '../../core/logger.js';

/** Refresh the per-code uses snapshot for a guild. */
export async function snapshotInvites(guild) {
  const invites = await guild.invites.fetch().catch(() => null);
  if (!invites) return;
  for (const invite of invites.values()) {
    await query(
      `INSERT INTO guild_invites (guild_id, code, uses, inviter_id) VALUES ($1,$2,$3,$4)
       ON CONFLICT (guild_id, code) DO UPDATE SET uses = EXCLUDED.uses, inviter_id = EXCLUDED.inviter_id`,
      [guild.id, invite.code, invite.uses ?? 0, invite.inviter?.id ?? null],
    );
  }
}

/** Work out which code brought this member in, and record the attribution. */
export async function attributeInvite(guild, member) {
  if (!member || member.user?.bot) return null;
  const invites = await guild.invites.fetch().catch(() => null);
  if (!invites) return null;
  const known = new Map((await many('SELECT code, uses FROM guild_invites WHERE guild_id = $1', [guild.id])).map((r) => [r.code, r.uses]));

  let matched = null;
  for (const invite of invites.values()) {
    if ((invite.uses ?? 0) > (known.get(invite.code) ?? 0)) {
      matched = invite;
      break;
    }
  }
  await snapshotInvites(guild);
  if (!matched?.inviter) return null;

  await query(
    `INSERT INTO invites (guild_id, invitee_id, inviter_id, invite_code, account_created_at, joined_at)
     VALUES ($1,$2,$3,$4,$5, now())
     ON CONFLICT (guild_id, invitee_id)
     DO UPDATE SET left_at = NULL, invite_code = EXCLUDED.invite_code, inviter_id = EXCLUDED.inviter_id, joined_at = now()`,
    [guild.id, member.id, matched.inviter.id, matched.code, member.user.createdAt],
  );
  log.debug(`invite ${matched.code} attributed to ${matched.inviter.id} for ${member.id}`);
  return matched.inviter.id;
}

/** The invited account left, so its credit no longer counts. */
export async function markLeft(guildId, memberId) {
  await query('UPDATE invites SET left_at = now() WHERE guild_id = $1 AND invitee_id = $2 AND left_at IS NULL', [guildId, memberId]);
}

/**
 * Verified invites for one inviter: invitee still in the server, not a bot, and
 * the invitee's own account is at least `minAccountDays` old.
 */
export async function countVerifiedInvites(guildId, inviterId, { minAccountDays = 7 } = {}) {
  const row = await one(
    `SELECT count(*)::int AS n FROM invites
     WHERE guild_id = $1 AND inviter_id = $2 AND left_at IS NULL
       AND account_created_at <= now() - make_interval(days => $3)`,
    [guildId, inviterId, Number(minAccountDays) || 0],
  );
  return row?.n ?? 0;
}
