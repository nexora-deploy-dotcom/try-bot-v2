import { PermissionFlagsBits } from 'discord.js';
import { fail } from './ui.js';

export const isAdmin = (member) =>
  Boolean(member?.permissions?.has(PermissionFlagsBits.Administrator) || member?.id === member?.guild?.ownerId);

export function hasAny(member, permissionBits = []) {
  if (!member) return false;
  if (isAdmin(member)) return true;
  return permissionBits.some((bit) => member.permissions.has(bit));
}

/** Guard a command. Returns true when the caller may continue. */
export async function requirePerm(interaction, { permissions = [], roles = [], adminOnly = false } = {}) {
  const member = interaction.member;
  if (adminOnly && !isAdmin(member)) {
    await fail(interaction, 'مش مسموح', 'الأمر ده للإدارة بس.');
    return false;
  }
  if (!permissions.length && !roles.length) return true;
  if (hasAny(member, permissions)) return true;
  const roleOk = roles.some((id) => id && member?.roles?.cache?.has(id));
  if (roleOk) return true;
  await fail(interaction, 'مش مسموح', 'مش عندك الصلاحية الكافية للأمر ده.');
  return false;
}

/** Check the bot itself can do what it needs before we touch anything. */
export function botCan(guild, ...permissions) {
  const me = guild?.members?.me;
  if (!me) return false;
  return permissions.every((p) => me.permissions.has(p));
}
