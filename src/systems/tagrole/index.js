import { SlashCommandBuilder, PermissionFlagsBits, ActivityType } from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { many, query } from '../../db/pool.js';
import { log } from '../../core/logger.js';

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('tagrole')
      .setDescription('رتبة لمن يحط تاج السيرفر في حالته')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
      .addSubcommand((s) =>
        s
          .setName('set')
          .setDescription('تحديد التاج والرتبة')
          .addStringOption((o) => o.setName('tag').setDescription('التاج المطلوب في الحالة').setRequired(true).setMaxLength(50))
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('toggle').setDescription('تشغيل/إيقاف النظام'))
      .addSubcommand((s) => s.setName('status').setDescription('حالة النظام'))
      .addSubcommand((s) => s.setName('scan').setDescription('فحص كل الأعضاء الآن')),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;
      const cfg = await getSection(guildId, 'tagrole');

      if (sub === 'set') {
        const tag = interaction.options.getString('tag');
        const role = interaction.options.getRole('role');
        await setSection(guildId, 'tagrole', { tag, roleId: role.id, enabled: true });
        return ok(interaction, 'تم', `أي عضو يحط **${tag}** في حالته هياخد **${role.name}**.`);
      }
      if (sub === 'toggle') {
        await setSection(guildId, 'tagrole', { enabled: !cfg.enabled });
        return ok(interaction, 'تم', !cfg.enabled ? 'نظام التاج اتشغّل.' : 'نظام التاج اتوقف.');
      }
      if (sub === 'status') {
        const holders = await query('SELECT count(*)::int AS n FROM tagrole_state WHERE guild_id = $1 AND has_tag', [guildId]);
        return reply(interaction, card({
          title: 'نظام التاج',
          body: [
            `**الحالة:** ${cfg.enabled ? 'شغّال 🟢' : 'متوقف 🔴'}`,
            `**التاج:** ${cfg.tag || 'غير محدد'}`,
            `**الرتبة:** ${cfg.roleId ? `<@&${cfg.roleId}>` : 'غير محددة'}`,
            `**عدد الحاملين:** ${holders.rows[0].n}`,
          ].join('\n'),
        }));
      }
      if (sub === 'scan') {
        await interaction.deferReply({ ephemeral: true });
        const result = await scanGuild(interaction.guild, cfg, interaction.client);
        return reply(interaction, card({
          title: 'خلص الفحص',
          body: `**اتضافت:** ${result.added}\n**اتشالت:** ${result.removed}\n**اتفحصوا:** ${result.checked}`,
          accent: brand.colors.success,
        }));
      }
    },
  },
];

function customStatus(member) {
  const activity = member.presence?.activities?.find((a) => a.type === ActivityType.Custom);
  return activity?.state ?? '';
}

export async function scanGuild(guild, cfg, client) {
  const settings = cfg ?? (await getSection(guild.id, 'tagrole'));
  const result = { added: 0, removed: 0, checked: 0 };
  if (!settings.enabled || !settings.tag || !settings.roleId) return result;
  const role = guild.roles.cache.get(settings.roleId);
  const me = guild.members.me;
  if (!role || !me || role.position >= me.roles.highest.position) return result;

  const members = await guild.members.fetch().catch(() => guild.members.cache);
  for (const member of members.values()) {
    if (member.user.bot) continue;
    result.checked++;
    const status = customStatus(member).toLowerCase();
    const hasTag = status.includes(settings.tag.toLowerCase());
    const hasRole = member.roles.cache.has(role.id);
    if (hasTag && !hasRole) {
      await member.roles.add(role, 'Tag in status').catch(() => {});
      result.added++;
    } else if (!hasTag && hasRole) {
      await member.roles.remove(role, 'Tag removed from status').catch(() => {});
      result.removed++;
    }
    await query(
      `INSERT INTO tagrole_state (guild_id, user_id, has_tag, checked_at) VALUES ($1,$2,$3,now())
       ON CONFLICT (guild_id, user_id) DO UPDATE SET has_tag = EXCLUDED.has_tag, checked_at = now()`,
      [guild.id, member.id, hasTag],
    );
  }
  return result;
}

export default {
  name: 'tagrole',
  commands,

  async onPresenceUpdate(_oldPresence, member) {
    if (!member?.guild) return;
    const cfg = await getSection(member.guild.id, 'tagrole');
    if (!cfg.enabled || !cfg.tag || !cfg.roleId) return;
    const role = member.guild.roles.cache.get(cfg.roleId);
    const me = member.guild.members.me;
    if (!role || !me || role.position >= me.roles.highest.position) return;
    const hasTag = customStatus(member).toLowerCase().includes(cfg.tag.toLowerCase());
    const hasRole = member.roles.cache.has(role.id);
    if (hasTag && !hasRole) {
      await member.roles.add(role, 'Tag in status').catch(() => {});
      await query(
        `INSERT INTO tagrole_state (guild_id, user_id, has_tag, checked_at) VALUES ($1,$2,true,now())
         ON CONFLICT (guild_id, user_id) DO UPDATE SET has_tag = true, checked_at = now()`,
        [member.guild.id, member.id],
      );
    } else if (!hasTag && hasRole) {
      await member.roles.remove(role, 'Tag removed from status').catch(() => {});
    }
  },

  async onReady() {
    log.debug('tagrole system ready');
  },
};

/** Called by the scheduler for the periodic sweep. */
export async function tickTagRole(client) {
  for (const guild of client.guilds.cache.values()) {
    const cfg = await getSection(guild.id, 'tagrole');
    if (!cfg.enabled) continue;
    const res = await scanGuild(guild, cfg, client);
    if (res.added || res.removed) log.info(`tagrole sweep ${guild.id}: +${res.added} -${res.removed}`);
  }
}
