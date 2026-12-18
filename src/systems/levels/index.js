import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  AttachmentBuilder,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply, progressBar } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { one, query, many } from '../../db/pool.js';
import { rankCard } from '../../core/cards.js';
import { log } from '../../core/logger.js';

const xpForLevel = (level) => 100 * level * level;
const levelFromXp = (xp) => Math.floor(Math.sqrt(Math.max(0, xp) / 100));

async function memberRow(guildId, userId) {
  return one(
    `INSERT INTO members (guild_id, user_id) VALUES ($1, $2)
     ON CONFLICT (guild_id, user_id) DO UPDATE SET guild_id = EXCLUDED.guild_id
     RETURNING *`,
    [guildId, userId],
  );
}

async function rankOf(guildId, userId) {
  const row = await one(
    `SELECT count(*)::int + 1 AS rank FROM members WHERE guild_id = $1 AND xp > (SELECT xp FROM members WHERE guild_id = $1 AND user_id = $2)`,
    [guildId, userId],
  );
  return row?.rank ?? 1;
}

async function applyLevelRoles(member, level) {
  const rows = await many('SELECT level, role_id FROM level_roles WHERE guild_id = $1 AND level <= $2 ORDER BY level ASC', [
    member.guild.id,
    level,
  ]);
  if (!rows.length) return;
  const me = member.guild.members.me;
  const usable = rows
    .map((r) => member.guild.roles.cache.get(r.role_id))
    .filter((role) => role && me && role.position < me.roles.highest.position);
  const missing = usable.filter((role) => !member.roles.cache.has(role.id));
  if (missing.length) await member.roles.add(missing, `وصل المستوى ${level}`).catch(() => {});
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('rank')
      .setDescription('مستواك أو مستوى عضو')
      .addUserOption((o) => o.setName('user').setDescription('العضو')),
    async run(interaction) {
      const user = interaction.options.getUser('user') ?? interaction.user;
      const row = await memberRow(interaction.guildId, user.id);
      const rank = await rankOf(interaction.guildId, user.id);
      const xp = Number(row.xp);
      const level = row.level;
      const current = xp - xpForLevel(level);
      const needed = xpForLevel(level + 1) - xpForLevel(level);
      await interaction.deferReply();
      try {
        const buffer = await rankCard({
          avatarUrl: user.displayAvatarURL({ extension: 'png', size: 512 }),
          name: user.globalName || user.username,
          level,
          xp: current,
          xpNeeded: needed,
          rank,
          messages: Number(row.messages),
        });
        const member = interaction.options.getMember('user') ?? interaction.member;
        const container = card({
          title: `${brand.emoji.level} كارت المستوى`,
          body: `${progressBar(current, needed)}\n**المستوى:** ${level} - **الترتيب:** #${rank}`,
          rows: [],
          image: 'attachment://rank.png',
          footer: brand.footer,
        });
        return interaction.editReply({ components: [container], files: [new AttachmentBuilder(buffer, { name: 'rank.png' })], flags: 32768 });
      } catch (err) {
        log.warn('rank card failed', err.message);
        return interaction.editReply({
          content: `**${user.username}** - المستوى ${level} - ${xp} XP - الترتيب #${rank}`,
        });
      }
    },
  },
  {
    data: new SlashCommandBuilder().setName('leaderboard').setDescription('أعلى 10 أعضاء في المستويات'),
    async run(interaction) {
      const rows = await many('SELECT user_id, xp, level, messages FROM members WHERE guild_id = $1 ORDER BY xp DESC LIMIT 10', [
        interaction.guildId,
      ]);
      if (!rows.length) return reply(interaction, card({ title: 'الليدربورد فاضي', body: 'لسه محدش اتكلم.' }));
      const medals = ['🥇', '🥈', '🥉'];
      const body = rows
        .map((r, i) => `${medals[i] ?? `\`${i + 1}\``} <@${r.user_id}> - المستوى **${r.level}** - ${Number(r.xp).toLocaleString('en-US')} XP`)
        .join('\n');
      return reply(interaction, card({ title: `${brand.emoji.level} ليدربورد ${interaction.guild.name}`, body, footer: brand.footer }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('levels')
      .setDescription('إعدادات المستويات')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('channel')
          .setDescription('روم إعلانات المستويات')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText)),
      )
      .addSubcommand((s) => s.setName('toggle').setDescription('تشغيل/إيقاف نظام الخبرة'))
      .addSubcommand((s) =>
        s
          .setName('role')
          .setDescription('رتبة مقابل مستوى')
          .addIntegerOption((o) => o.setName('level').setDescription('المستوى').setRequired(true).setMinValue(1).setMaxValue(500))
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('role_remove')
          .setDescription('حذف رتبة مستوى')
          .addIntegerOption((o) => o.setName('level').setDescription('المستوى').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('addxp')
          .setDescription('إضافة XP لعضو (إدارة)')
          .addUserOption((o) => o.setName('user').setDescription('العضو').setRequired(true))
          .addIntegerOption((o) => o.setName('amount').setDescription('كم XP').setRequired(true)),
      ),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;
      if (sub === 'channel') {
        const channel = interaction.options.getChannel('channel');
        await setSection(guildId, 'levels', { announceChannel: channel?.id ?? null });
        return ok(interaction, 'تم', channel ? `إعلانات المستويات هتكون في ${channel}.` : 'الإعلانات اتقفلت.');
      }
      if (sub === 'toggle') {
        const cfg = await getSection(guildId, 'levels');
        await setSection(guildId, 'levels', { enabled: !cfg.enabled });
        return ok(interaction, 'تم', !cfg.enabled ? 'نظام الخبرة اتشغّل.' : 'نظام الخبرة اتوقف.');
      }
      if (sub === 'role') {
        const level = interaction.options.getInteger('level');
        const role = interaction.options.getRole('role');
        await query(
          `INSERT INTO level_roles (guild_id, level, role_id) VALUES ($1,$2,$3)
           ON CONFLICT (guild_id, level) DO UPDATE SET role_id = EXCLUDED.role_id`,
          [guildId, level, role.id],
        );
        return ok(interaction, 'تم', `المستوى **${level}** هياخد **${role.name}**.`);
      }
      if (sub === 'role_remove') {
        const level = interaction.options.getInteger('level');
        await query('DELETE FROM level_roles WHERE guild_id = $1 AND level = $2', [guildId, level]);
        return ok(interaction, 'تم', `رتبة المستوى ${level} اتشالت.`);
      }
      if (sub === 'addxp') {
        const user = interaction.options.getUser('user');
        const amount = interaction.options.getInteger('amount');
        await memberRow(guildId, user.id);
        await query('UPDATE members SET xp = xp + $3 WHERE guild_id = $1 AND user_id = $2', [guildId, user.id, amount]);
        return ok(interaction, 'تم', `ضفت **${amount}** XP لـ **${user.tag}**.`);
      }
    },
  },
];

export default {
  name: 'levels',
  commands,

  async onMessage(message) {
    const settings = await getSection(message.guild.id, 'levels');
    if (!settings.enabled) return;
    const row = await memberRow(message.guild.id, message.author.id);
    const now = Date.now();
    const last = row.last_xp_at ? new Date(row.last_xp_at).getTime() : 0;
    if (now - last < (settings.cooldownSeconds ?? 60) * 1000) return;

    const gained = Math.floor(Math.random() * ((settings.xpMax ?? 25) - (settings.xpMin ?? 15) + 1)) + (settings.xpMin ?? 15);
    const xp = Number(row.xp) + gained;
    const level = levelFromXp(xp);
    await query(
      'UPDATE members SET xp = $3, level = $4, messages = messages + 1, last_xp_at = now() WHERE guild_id = $1 AND user_id = $2',
      [message.guild.id, message.author.id, xp, level],
    );
    await query(
      `INSERT INTO guild_stats (guild_id, day, messages) VALUES ($1, CURRENT_DATE, 1)
       ON CONFLICT (guild_id, day) DO UPDATE SET messages = guild_stats.messages + 1`,
      [message.guild.id],
    );

    if (level > row.level) {
      const member = message.member;
      if (member) await applyLevelRoles(member, level);
      if (settings.announce && settings.announceChannel) {
        const channel = message.guild.channels.cache.get(settings.announceChannel);
        if (channel?.isTextBased()) {
          await channel
            .send({
              components: [
                card({
                  title: `${brand.emoji.level} مستوى جديد!`,
                  body: `<@${message.author.id}> وصل **المستوى ${level}** 🎉`,
                  accent: brand.colors.success,
                  footer: brand.footer,
                }),
              ],
              flags: 32768,
            })
            .catch(() => {});
        }
      }
    }
  },

  async onReady() {
    log.debug('levels system ready');
  },
};
