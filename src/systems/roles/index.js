import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ButtonStyle,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply, row, button, select, payload } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { many, query } from '../../db/pool.js';

async function autoroleList(guildId) {
  const rows = await many('SELECT role_id FROM autoroles WHERE guild_id = $1', [guildId]);
  return rows.map((r) => r.role_id);
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('autorole')
      .setDescription('رتبة تلقائية لكل عضو جديد')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
      .addSubcommand((s) =>
        s
          .setName('add')
          .setDescription('إضافة رتبة تلقائية')
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('remove')
          .setDescription('إزالة رتبة تلقائية')
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('list').setDescription('عرض الرتب التلقائية')),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [PermissionFlagsBits.ManageRoles] }))) return;
      const sub = interaction.options.getSubcommand();
      if (sub === 'add') {
        const role = interaction.options.getRole('role');
        await query('INSERT INTO autoroles (guild_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [interaction.guildId, role.id]);
        return ok(interaction, 'تم', `**${role.name}** هتتدي لكل عضو جديد.`);
      }
      if (sub === 'remove') {
        const role = interaction.options.getRole('role');
        await query('DELETE FROM autoroles WHERE guild_id = $1 AND role_id = $2', [interaction.guildId, role.id]);
        return ok(interaction, 'تم', `**${role.name}** اتشالت من الرتب التلقائية.`);
      }
      const ids = await autoroleList(interaction.guildId);
      return reply(interaction, card({
        title: 'الرتب التلقائية',
        body: ids.length ? ids.map((id) => `<@&${id}>`).join('\n') : 'مفيش رتب تلقائية دلوقتي.',
      }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('roles')
      .setDescription('لوحة رتب يختار منها الأعضاء')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
      .addSubcommand((s) =>
        s
          .setName('panel')
          .setDescription('إنشاء لوحة الرتب')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true))
          .addStringOption((o) => o.setName('roles').setDescription('منشن الرتب مفصولة بمسافة').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('add')
          .setDescription('إضافة رتبة للوحة الموجودة')
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true))
          .addStringOption((o) => o.setName('label').setDescription('الوصف تحت الاسم'))
          .addStringOption((o) => o.setName('emoji').setDescription('إيموجي')),
      )
      .addSubcommand((s) => s.setName('list').setDescription('عرض رتب اللوحة')),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [PermissionFlagsBits.ManageRoles] }))) return;
      const sub = interaction.options.getSubcommand();
      const cfg = await getSection(interaction.guildId, 'roles');

      if (sub === 'add') {
        const role = interaction.options.getRole('role');
        const list = cfg.selfRoles ?? [];
        if (list.some((r) => r.id === role.id)) return fail(interaction, 'موجودة', 'الرتبة دي في اللوحة خلاص.');
        if (list.length >= 25) return fail(interaction, 'اللوحة مليانة', 'الحد الأقصى 25 رتبة في اللوحة.');
        list.push({
          id: role.id,
          label: interaction.options.getString('label') || role.name,
          emoji: interaction.options.getString('emoji') || undefined,
        });
        await setSection(interaction.guildId, 'roles', { selfRoles: list });
        return ok(interaction, 'تم', `**${role.name}** اتضافت للوحة.`);
      }

      if (sub === 'list') {
        const list = cfg.selfRoles ?? [];
        return reply(interaction, card({
          title: 'رتب اللوحة',
          body: list.length ? list.map((r) => `<@&${r.id}> - ${r.label}`).join('\n') : 'اللوحة فاضية.',
        }));
      }

      // panel
      const channel = interaction.options.getChannel('channel');
      const raw = interaction.options.getString('roles');
      const ids = [...raw.matchAll(/<@&(\d+)>/g)].map((m) => m[1]);
      if (!ids.length) return fail(interaction, 'مش لاقي رتب', 'اكتب منشن الرتب زي <@&123456789>.');
      const list = ids.slice(0, 25).map((id) => {
        const role = interaction.guild.roles.cache.get(id);
        return { id, label: role?.name ?? id };
      });
      await setSection(interaction.guildId, 'roles', { selfRoles: list, reactionRolesEnabled: true });

      const container = card({
        title: `${brand.emoji.role} اختر رتبك`,
        body: 'اختار من القائمة تحت، وتقدر تشيل الرتبة بنفس الطريقة.',
        rows: [
          select(
            'roles:toggle',
            'اختار رتبة',
            list.map((r) => ({ label: r.label.slice(0, 100), value: r.id })),
            { min: 1, max: list.length > 5 ? 5 : list.length },
          ),
        ],
        footer: brand.footer,
      });
      const message = await channel.send(payload(container));
      await setSection(interaction.guildId, 'roles', { panelMessageId: message.id, panelChannelId: channel.id });
      return ok(interaction, 'اللوحة جاهزة', `اللوحة اتبعتت في ${channel}.`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('reactionrole')
      .setDescription('رتبة عن طريق رياكشن')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
      .addSubcommand((s) =>
        s
          .setName('add')
          .setDescription('ربط إيموجي برتبة على رسالة')
          .addStringOption((o) => o.setName('message_id').setDescription('ID الرسالة').setRequired(true))
          .addStringOption((o) => o.setName('emoji').setDescription('الإيموجي').setRequired(true))
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('remove')
          .setDescription('إزالة ربط')
          .addStringOption((o) => o.setName('message_id').setDescription('ID الرسالة').setRequired(true))
          .addStringOption((o) => o.setName('emoji').setDescription('الإيموجي').setRequired(true)),
      ),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [PermissionFlagsBits.ManageRoles] }))) return;
      const sub = interaction.options.getSubcommand();
      const messageId = interaction.options.getString('message_id');
      const emoji = interaction.options.getString('emoji');
      if (sub === 'remove') {
        await query('DELETE FROM reaction_roles WHERE guild_id = $1 AND message_id = $2 AND emoji = $3', [
          interaction.guildId, messageId, emoji,
        ]);
        return ok(interaction, 'تم', 'الربط اتشال.');
      }
      const role = interaction.options.getRole('role');
      await query(
        `INSERT INTO reaction_roles (guild_id, channel_id, message_id, emoji, role_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (guild_id, message_id, emoji) DO UPDATE SET role_id = EXCLUDED.role_id`,
        [interaction.guildId, interaction.channelId, messageId, emoji, role.id],
      );
      return ok(interaction, 'تم', `**${emoji}** هيدي **${role.name}**.`);
    },
  },
];

export default {
  name: 'roles',
  commands,

  async onMemberAdd(member) {
    const ids = await autoroleList(member.guild.id);
    if (!ids.length) return;
    const me = member.guild.members.me;
    const usable = ids.filter((id) => {
      const role = member.guild.roles.cache.get(id);
      return role && me && role.position < me.roles.highest.position;
    });
    if (usable.length) await member.roles.add(usable, 'Autorole').catch(() => {});
  },

  async onSelect(interaction, { getSettings }) {
    if (interaction.customId !== 'roles:toggle') return;
    const settings = await getSettings(interaction.guildId);
    const allowed = new Set((settings.roles?.selfRoles ?? []).map((r) => r.id));
    const picked = interaction.values.filter((v) => allowed.has(v));
    if (!picked.length) return fail(interaction, 'مش متاح', 'الرتب دي مش في اللوحة.');
    const member = interaction.member;
    const me = interaction.guild.members.me;
    const added = [];
    const removed = [];
    for (const roleId of picked) {
      const role = interaction.guild.roles.cache.get(roleId);
      if (!role || role.position >= me.roles.highest.position) continue;
      if (member.roles.cache.has(roleId)) {
        await member.roles.remove(roleId, 'Self role panel').catch(() => {});
        removed.push(role.name);
      } else {
        await member.roles.add(roleId, 'Self role panel').catch(() => {});
        added.push(role.name);
      }
    }
    const lines = [
      added.length ? `${brand.emoji.check} اتضافت: ${added.join(', ')}` : null,
      removed.length ? `${brand.emoji.cross} اتشالت: ${removed.join(', ')}` : null,
    ].filter(Boolean);
    return reply(interaction, card({
      title: 'تم تحديث رتبك',
      body: lines.join('\n') || 'مفيش تغيير.',
      accent: brand.colors.success,
    }));
  },

  async onReactionAdd(reaction, user) {
    if (user.bot) return;
    if (reaction.partial) await reaction.fetch().catch(() => {});
    const message = reaction.message;
    if (!message.guild) return;
    const emoji = reaction.emoji.id ? `<:${reaction.emoji.name}:${reaction.emoji.id}>` : reaction.emoji.name;
    const rows = await many(
      'SELECT role_id FROM reaction_roles WHERE guild_id = $1 AND message_id = $2 AND (emoji = $3 OR emoji = $4)',
      [message.guild.id, message.id, emoji, reaction.emoji.name],
    );
    if (!rows.length) return;
    const member = await message.guild.members.fetch(user.id).catch(() => null);
    if (!member) return;
    for (const r of rows) await member.roles.add(r.role_id, 'Reaction role').catch(() => {});
  },

  async onReactionRemove(reaction, user) {
    if (user.bot) return;
    if (reaction.partial) await reaction.fetch().catch(() => {});
    const message = reaction.message;
    if (!message.guild) return;
    const emoji = reaction.emoji.id ? `<:${reaction.emoji.name}:${reaction.emoji.id}>` : reaction.emoji.name;
    const rows = await many(
      'SELECT role_id FROM reaction_roles WHERE guild_id = $1 AND message_id = $2 AND (emoji = $3 OR emoji = $4)',
      [message.guild.id, message.id, emoji, reaction.emoji.name],
    );
    if (!rows.length) return;
    const member = await message.guild.members.fetch(user.id).catch(() => null);
    if (!member) return;
    for (const r of rows) await member.roles.remove(r.role_id, 'Reaction role').catch(() => {});
  },
};
