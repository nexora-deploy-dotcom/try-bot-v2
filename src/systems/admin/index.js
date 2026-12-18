import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, reply, ok, fail, timestamp, payload } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { parseDuration, formatDuration } from '../../core/time.js';
import { createCase, listCases, getCase, deactivateCase, countActiveWarns } from '../../db/cases.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { log } from '../../core/logger.js';

const MOD = PermissionFlagsBits;

async function modLog(guild, settings, embed) {
  const channelId = settings.admin?.modLogChannel;
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel?.isTextBased()) return;
  await channel.send({ embeds: [embed] }).catch(() => {});
}

function caseEmbed({ action, target, moderator, reason, caseNumber, color = brand.colors.primary, extra }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: `${brand.name} - ${action}` })
    .addFields(
      { name: 'العضو', value: `${target.tag ?? target.username ?? target} \`${target.id ?? ''}\``, inline: true },
      { name: 'الإداري', value: `${moderator}`, inline: true },
      { name: 'السبب', value: reason || 'بدون سبب', inline: false },
    )
    .setFooter({ text: `Case #${String(caseNumber).padStart(4, '0')} - ${brand.footer}` })
    .setTimestamp();
  if (extra) embed.addFields({ name: 'تفاصيل', value: extra, inline: false });
  return embed;
}

async function fetchTarget(interaction) {
  const user = interaction.options.getUser('user');
  const member = interaction.options.getMember('user');
  return { user, member };
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('ban')
      .setDescription('حظر عضو من السيرفر')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('السبب').setRequired(false))
      .addIntegerOption((o) =>
        o.setName('delete_days').setDescription('مسح رسايله من كام يوم (0-7)').setMinValue(0).setMaxValue(7),
      )
      .setDefaultMemberPermissions(MOD.BanMembers),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.BanMembers] }))) return;
      const { user, member } = await fetchTarget(interaction);
      const reason = interaction.options.getString('reason') ?? 'بدون سبب';
      const days = interaction.options.getInteger('delete_days') ?? 0;
      if (member && !member.bannable) return fail(interaction, 'مش قادر أحظره', 'العضو أعلى من البوت في الرتب.');
      await interaction.guild.members.ban(user.id, {
        reason: `${interaction.user.tag}: ${reason}`,
        deleteMessageSeconds: days * 86400,
      });
      const c = await createCase({ guildId: interaction.guildId, type: 'ban', userId: user.id, modId: interaction.user.id, reason });
      const settings = await getSection(interaction.guildId, 'admin');
      await modLog(interaction.guild, { admin: settings }, caseEmbed({
        action: 'حظر', target: user, moderator: interaction.user.tag, reason, caseNumber: c.case_number, color: brand.colors.danger,
      }));
      return ok(interaction, 'تم الحظر', `**${user.tag}** اتشال من السيرفر.\n**رقم الحالة:** #${String(c.case_number).padStart(4, '0')}`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('unban')
      .setDescription('رفع حظر عضو بالـ ID')
      .addStringOption((o) => o.setName('user_id').setDescription('ID العضو أو منشن').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('السبب'))
      .setDefaultMemberPermissions(MOD.BanMembers),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.BanMembers] }))) return;
      const id = interaction.options.getString('user_id').replace(/[<@!>]/g, '').trim();
      const reason = interaction.options.getString('reason') ?? 'بدون سبب';
      const banned = await interaction.guild.bans.fetch(id).catch(() => null);
      if (!banned) return fail(interaction, 'مش محظور', 'مفيش حظر بالـ ID ده.');
      await interaction.guild.members.unban(id, `${interaction.user.tag}: ${reason}`);
      const c = await createCase({ guildId: interaction.guildId, type: 'unban', userId: id, modId: interaction.user.id, reason });
      const settings = await getSection(interaction.guildId, 'admin');
      await modLog(interaction.guild, { admin: settings }, caseEmbed({
        action: 'رفع حظر', target: banned.user, moderator: interaction.user.tag, reason,
        caseNumber: c.case_number, color: brand.colors.success,
      }));
      return ok(interaction, 'اترفع الحظر', `**${banned.user.tag}** يقدر يرجع السيرفر تاني.\n**رقم الحالة:** #${String(c.case_number).padStart(4, '0')}`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('kick')
      .setDescription('طرد عضو من السيرفر')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('السبب'))
      .setDefaultMemberPermissions(MOD.KickMembers),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.KickMembers] }))) return;
      const { user, member } = await fetchTarget(interaction);
      if (!member) return fail(interaction, 'مش لاقيه', 'العضو مش موجود في السيرفر.');
      if (!member.kickable) return fail(interaction, 'مش قادر أطرده', 'العضو أعلى من البوت في الرتب.');
      const reason = interaction.options.getString('reason') ?? 'بدون سبب';
      await member.kick(`${interaction.user.tag}: ${reason}`);
      const c = await createCase({ guildId: interaction.guildId, type: 'kick', userId: user.id, modId: interaction.user.id, reason });
      return ok(interaction, 'تم الطرد', `**${user.tag}** اتطرد.\n**رقم الحالة:** #${String(c.case_number).padStart(4, '0')}`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('timeout')
      .setDescription('إسكات عضو مؤقتًا (timeout)')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
      .addStringOption((o) => o.setName('duration').setDescription('المدة مثل 10m أو 2h أو 1d').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('السبب'))
      .setDefaultMemberPermissions(MOD.ModerateMembers),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ModerateMembers] }))) return;
      const { user, member } = await fetchTarget(interaction);
      if (!member) return fail(interaction, 'مش لاقيه', 'العضو مش موجود في السيرفر.');
      const ms = parseDuration(interaction.options.getString('duration'));
      if (!ms || ms > 28 * 86400000) return fail(interaction, 'مدة غير صالحة', 'أقصى مدة 28 يوم. مثال: `10m`, `2h`, `7d`.');
      const reason = interaction.options.getString('reason') ?? 'بدون سبب';
      if (!member.moderatable) return fail(interaction, 'مش قادر', 'العضو أعلى من البوت في الرتب.');
      await member.timeout(ms, `${interaction.user.tag}: ${reason}`);
      const c = await createCase({
        guildId: interaction.guildId, type: 'timeout', userId: user.id, modId: interaction.user.id,
        reason, durationMs: ms, expiresAt: new Date(Date.now() + ms),
      });
      return ok(interaction, 'تم الإسكات', `**${user.tag}** مسكوت لمدة **${formatDuration(ms)}**.\n**رقم الحالة:** #${String(c.case_number).padStart(4, '0')}`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('warn')
      .setDescription('تحذير عضو')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('السبب').setRequired(true))
      .setDefaultMemberPermissions(MOD.ModerateMembers),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ModerateMembers] }))) return;
      const { user, member } = await fetchTarget(interaction);
      const reason = interaction.options.getString('reason');
      const c = await createCase({ guildId: interaction.guildId, type: 'warn', userId: user.id, modId: interaction.user.id, reason });
      const total = await countActiveWarns(interaction.guildId, user.id);
      const admin = await getSection(interaction.guildId, 'admin');
      const threshold = admin.warnThreshold ?? 3;
      if (member?.moderatable && total >= threshold) {
        await member.timeout(60 * 60 * 1000, `وصل ${total} تحذيرات`).catch(() => {});
      }
      try {
        await user.send(payload(card({
          title: `${brand.emoji.warn} تحذير في ${interaction.guild.name}`,
          body: `**السبب:** ${reason}\n**التحذيرات:** ${total}/${threshold}`,
          footer: `#${String(c.case_number).padStart(4, '0')} - ${brand.footer}`,
          accent: brand.colors.warning,
        })));
      } catch {
        /* DMs closed */
      }
      return ok(interaction, 'تم التحذير', `**${user.tag}** عنده دلوقتي **${total}** تحذير.\n**رقم الحالة:** #${String(c.case_number).padStart(4, '0')}`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('warnings')
      .setDescription('كل تحذيرات عضو')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
      .setDefaultMemberPermissions(MOD.ModerateMembers),
    async run(interaction) {
      const { user } = await fetchTarget(interaction);
      const rows = (await listCases(interaction.guildId, user.id, 20)).filter((r) => r.type === 'warn');
      if (!rows.length) return reply(interaction, card({ title: 'مفيش تحذيرات', body: `**${user.tag}** نضيف ✨` }));
      const lines = rows.map(
        (r) => `\`#${String(r.case_number).padStart(4, '0')}\` ${r.active ? '🟡' : '⚪'} ${r.reason} — ${timestamp(r.created_at, 'd')} بواسطة <@${r.mod_id}>`,
      );
      return reply(interaction, card({ title: `تحذيرات ${user.tag}`, body: lines.join('\n'), footer: `${rows.length} تحذير` }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('delwarn')
      .setDescription('إلغاء تحذير برقم الحالة')
      .addIntegerOption((o) => o.setName('case').setDescription('رقم الحالة').setRequired(true))
      .setDefaultMemberPermissions(MOD.ModerateMembers),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ModerateMembers] }))) return;
      const c = await getCase(interaction.guildId, interaction.options.getInteger('case'));
      if (!c || c.type !== 'warn') return fail(interaction, 'مش لاقي الحالة', 'مفيش تحذير بالرقم ده.');
      await deactivateCase(c.id);
      return ok(interaction, 'اتشال', `التحذير \`#${String(c.case_number).padStart(4, '0')}\` بقى غير فعّال.`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('case')
      .setDescription('تفاصيل حالة إدارية')
      .addIntegerOption((o) => o.setName('number').setDescription('رقم الحالة').setRequired(true))
      .setDefaultMemberPermissions(MOD.ModerateMembers),
    async run(interaction) {
      const c = await getCase(interaction.guildId, interaction.options.getInteger('number'));
      if (!c) return fail(interaction, 'مش لاقي الحالة', 'مفيش حالة بالرقم ده.');
      return reply(interaction, card({
        title: `Case #${String(c.case_number).padStart(4, '0')} - ${c.type}`,
        body: [
          `**العضو:** <@${c.user_id}> \`${c.user_id}\``,
          `**الإداري:** <@${c.mod_id}>`,
          `**السبب:** ${c.reason || 'بدون سبب'}`,
          `**التاريخ:** ${timestamp(c.created_at, 'f')}`,
          c.expires_at ? `**ينتهي:** ${timestamp(c.expires_at, 'R')}` : null,
          `**الحالة:** ${c.active ? 'فعّالة' : 'ملغية'}`,
        ].filter(Boolean).join('\n'),
        accent: c.active ? brand.colors.primary : brand.colors.muted,
      }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('purge')
      .setDescription('مسح رسايل من الروم')
      .addIntegerOption((o) => o.setName('count').setDescription('عدد الرسايل (1-100)').setRequired(true).setMinValue(1).setMaxValue(100))
      .addUserOption((o) => o.setName('user').setDescription('امسح رسايل عضو معين بس'))
      .setDefaultMemberPermissions(MOD.ManageMessages),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ManageMessages] }))) return;
      const count = interaction.options.getInteger('count');
      const user = interaction.options.getUser('user');
      await interaction.deferReply({ ephemeral: true });
      const messages = await interaction.channel.messages.fetch({ limit: 100 });
      let targets = [...messages.values()].slice(0, count);
      if (user) targets = [...messages.values()].filter((m) => m.author.id === user.id).slice(0, count);
      const deleted = await interaction.channel.bulkDelete(targets, true).catch(() => null);
      return reply(interaction, card({
        title: `${brand.emoji.check} تم المسح`,
        body: `مسحت **${deleted?.size ?? 0}** رسالة${user ? ` من ${user.tag}` : ''}.`,
        accent: brand.colors.success,
      }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('slowmode')
      .setDescription('تحديد سرعة الكتابة في الروم')
      .addIntegerOption((o) => o.setName('seconds').setDescription('ثواني (0 للإلغاء)').setRequired(true).setMinValue(0).setMaxValue(21600))
      .setDefaultMemberPermissions(MOD.ManageChannels),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ManageChannels] }))) return;
      const seconds = interaction.options.getInteger('seconds');
      await interaction.channel.setRateLimitPerUser(seconds, `بواسطة ${interaction.user.tag}`);
      return ok(interaction, 'تم', seconds ? `السرعة بقت **${seconds} ثانية** لكل رسالة.` : 'السلومود اتقفل.');
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('lock')
      .setDescription('قفل الروم (الأعضاء ميعرفوش يكتبوا)')
      .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(MOD.ManageChannels),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ManageChannels] }))) return;
      const channel = interaction.options.getChannel('channel') ?? interaction.channel;
      await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: false });
      return ok(interaction, 'الروم اتقفل', `${channel} بقى مقفول.`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('unlock')
      .setDescription('فتح الروم')
      .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(MOD.ManageChannels),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ManageChannels] }))) return;
      const channel = interaction.options.getChannel('channel') ?? interaction.channel;
      await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: null });
      return ok(interaction, 'الروم اتفتح', `${channel} بقى مفتوح.`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('nick')
      .setDescription('تغيير اسم عضو')
      .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
      .addStringOption((o) => o.setName('name').setDescription('الاسم الجديد (سيبه فاضي للمسح)'))
      .setDefaultMemberPermissions(MOD.ManageNicknames),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ManageNicknames] }))) return;
      const { user, member } = await fetchTarget(interaction);
      if (!member) return fail(interaction, 'مش لاقيه', 'العضو مش موجود.');
      const name = interaction.options.getString('name');
      if (!member.manageable) return fail(interaction, 'مش قادر', 'العضو أعلى من البوت.');
      await member.setNickname(name ?? null, `بواسطة ${interaction.user.tag}`);
      return ok(interaction, 'تم', name ? `اسم **${user.tag}** بقى **${name}**.` : `مسحت اسم **${user.tag}**.`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('role')
      .setDescription('إضافة أو إزالة رتبة')
      .addSubcommand((s) =>
        s
          .setName('add')
          .setDescription('إضافة رتبة لعضو')
          .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('remove')
          .setDescription('إزالة رتبة من عضو')
          .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true)),
      )
      .setDefaultMemberPermissions(MOD.ManageRoles),
    async run(interaction) {
      if (!(await requirePerm(interaction, { permissions: [MOD.ManageRoles] }))) return;
      const sub = interaction.options.getSubcommand();
      const user = interaction.options.getUser('user');
      const role = interaction.options.getRole('role');
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      if (!member) return fail(interaction, 'مش لاقيه', 'العضو مش موجود.');
      const me = interaction.guild.members.me;
      if (role.position >= me.roles.highest.position) return fail(interaction, 'مش قادر', 'الرتبة أعلى من رتبة البوت.');
      if (sub === 'add') await member.roles.add(role, `بواسطة ${interaction.user.tag}`);
      else await member.roles.remove(role, `بواسطة ${interaction.user.tag}`);
      return ok(interaction, 'تم', `${sub === 'add' ? 'أضفت' : 'شلت'} **${role.name}** ${sub === 'add' ? 'لـ' : 'من'} **${user.tag}**.`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('modlog')
      .setDescription('تحديد روم سجل الإدارة')
      .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true))
      .setDefaultMemberPermissions(MOD.Administrator),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const channel = interaction.options.getChannel('channel');
      await setSection(interaction.guildId, 'admin', { modLogChannel: channel.id });
      return ok(interaction, 'تم', `سجل الإدارة بقى في ${channel}.`);
    },
  },
];

export default {
  name: 'admin',
  commands,
  async onReady() {
    log.debug('admin system ready');
  },
};
