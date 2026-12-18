import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ButtonStyle,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply, row, button, payload, timestamp } from '../../core/ui.js';
import { bannerAttachment } from '../../core/banners.js';
import { ContainerBuilder, MediaGalleryBuilder } from 'discord.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection } from '../../db/guild-config.js';
import { one, query, many } from '../../db/pool.js';
import { parseDuration, formatDuration } from '../../core/time.js';
import { log } from '../../core/logger.js';

function giveawayCard(g, entryCount, ended = false, winners = []) {
  const req = [];
  if (g.requirements?.level) req.push(`المستوى ${g.requirements.level}+`);
  if (g.requirements?.role_id) req.push(`رتبة <@&${g.requirements.role_id}>`);
  if (g.requirements?.boosters_only) req.push('البوسترات بس');
  return card({
    title: `${brand.emoji.gift} ${g.prize}`,
    body: g.description || 'اضغط الزر تحت عشان تدخل السحب.',
    fields: [
      `**الفائزين:** ${g.winners}`,
      `**ينتهي:** ${ended ? 'خلص' : timestamp(g.ends_at, 'R')}`,
      req.length ? `**الشروط:** ${req.join(' • ')}` : null,
      ended
        ? `**النتيجة:** ${winners.length ? winners.map((w) => `<@${w}>`).join(', ') : 'مفيش فائز'}`
        : `**المشاركين:** ${entryCount}`,
    ].filter(Boolean),
    rows: ended
      ? []
      : [row(button(`give:enter:${g.id}`, 'شارك', ButtonStyle.Primary, { emoji: '🎉' }), button(`give:entries:${g.id}`, 'المشاركين', ButtonStyle.Secondary))],
    accent: ended ? brand.colors.muted : brand.colors.primary,
    footer: `بواسطة <@${g.host_id}> - ${brand.footer}`,
  });
}

function meetsRequirements(member, g) {
  const req = g.requirements ?? {};
  if (req.role_id && !member.roles.cache.has(req.role_id)) return `محتاج رتبة <@&${req.role_id}>`;
  if (req.boosters_only && !member.premiumSince) return 'السحب للبوسترات بس';
  return null;
}

async function finishGiveaway(client, giveaway, { reroll = false } = {}) {
  const entries = await many('SELECT user_id FROM giveaway_entries WHERE giveaway_id = $1', [giveaway.id]);
  const pool = entries.map((e) => e.user_id);
  const winners = [];
  const want = Math.min(giveaway.winners, pool.length);
  while (winners.length < want && pool.length) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }
  if (!reroll) await query('UPDATE giveaways SET ended = true WHERE id = $1', [giveaway.id]);
  const channel = await client.channels.fetch(giveaway.channel_id).catch(() => null);
  if (channel?.isTextBased()) {
    const message = await channel.messages.fetch(giveaway.message_id).catch(() => null);
    const container = giveawayCard(giveaway, entries.length, true, winners);
    if (message) await message.edit(payload(container)).catch(() => {});
    const announce = card({
      title: reroll ? `${brand.emoji.gift} سحب جديد` : `${brand.emoji.gift} خلص السحب`,
      body: winners.length
        ? `**الجائزة:** ${giveaway.prize}\n**الفائز${winners.length > 1 ? 'ين' : ''}:** ${winners.map((w) => `<@${w}>`).join(', ')}\nمبروك! كلّم <@${giveaway.host_id}> لاستلام الجايزة.`
        : `**الجائزة:** ${giveaway.prize}\nمفيش مشاركين كفاية، السحب اتلغى.`,
      accent: brand.colors.success,
    });
    await channel.send(payload(announce)).catch(() => {});
  }
  return winners;
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('giveaway')
      .setDescription('نظام السحوبات')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('start')
          .setDescription('بدء سحب جديد')
          .addStringOption((o) => o.setName('prize').setDescription('الجائزة').setRequired(true).setMaxLength(200))
          .addStringOption((o) => o.setName('duration').setDescription('المدة مثل 1h أو 1d').setRequired(true))
          .addIntegerOption((o) => o.setName('winners').setDescription('عدد الفائزين').setMinValue(1).setMaxValue(20))
          .addStringOption((o) => o.setName('description').setDescription('وصف').setMaxLength(500))
          .addIntegerOption((o) => o.setName('level').setDescription('أقل مستوى للمشاركة').setMinValue(0))
          .addRoleOption((o) => o.setName('role').setDescription('رتبة مطلوبة'))
          .addBooleanOption((o) => o.setName('boosters_only').setDescription('للبوسترات بس'))
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText)),
      )
      .addSubcommand((s) =>
        s
          .setName('end')
          .setDescription('إنهاء سحب فورًا')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم السحب').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('reroll')
          .setDescription('سحب فائز جديد')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم السحب').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('list').setDescription('السحوبات الشغالة')),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'start') {
        const ms = parseDuration(interaction.options.getString('duration'));
        if (!ms || ms < 30_000) return fail(interaction, 'مدة غير صالحة', 'أقل مدة 30 ثانية. مثال: `30m`, `2h`, `1d`.');
        const channel = interaction.options.getChannel('channel') ?? interaction.channel;
        const prize = interaction.options.getString('prize');
        const winners = interaction.options.getInteger('winners') ?? 1;
        const description = interaction.options.getString('description');
        const requirements = {
          level: interaction.options.getInteger('level') ?? undefined,
          role_id: interaction.options.getRole('role')?.id,
          boosters_only: interaction.options.getBoolean('boosters_only') ?? false,
        };
        const endsAt = new Date(Date.now() + ms);
        const row_ = await one(
          `INSERT INTO giveaways (guild_id, channel_id, message_id, prize, description, winners, host_id, requirements, ends_at)
           VALUES ($1,$2,'pending',$3,$4,$5,$6,$7,$8) RETURNING *`,
          [guildId, channel.id, prize, description, winners, interaction.user.id, requirements, endsAt],
        );
        const banner = bannerAttachment('giveaway');
        if (banner) {
          await channel
            .send({
              components: [new ContainerBuilder().addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: banner.url } }))],
              files: [banner.file],
              flags: 32768,
            })
            .catch(() => {});
        }
        const container = giveawayCard(row_, 0);
        const message = await channel.send(payload(container));
        await query('UPDATE giveaways SET message_id = $2 WHERE id = $1', [row_.id, message.id]);
        return ok(interaction, 'السحب بدأ', `**${prize}** - بينتهي ${timestamp(endsAt, 'R')}\n**رقم السحب:** ${row_.id}`);
      }

      if (sub === 'end' || sub === 'reroll') {
        const id = interaction.options.getInteger('id');
        const g = await one('SELECT * FROM giveaways WHERE id = $1 AND guild_id = $2', [id, guildId]);
        if (!g) return fail(interaction, 'مش لاقي السحب', 'مفيش سحب بالرقم ده.');
        await interaction.deferReply({ ephemeral: true });
        const winners = await finishGiveaway(interaction.client, g, { reroll: sub === 'reroll' });
        return reply(interaction, card({
          title: sub === 'reroll' ? 'تم السحب من جديد' : 'السحب خلص',
          body: winners.length ? winners.map((w) => `<@${w}>`).join(', ') : 'مفيش مشاركين.',
          accent: brand.colors.success,
        }));
      }

      const rows = await many('SELECT * FROM giveaways WHERE guild_id = $1 AND ended = false ORDER BY ends_at ASC', [guildId]);
      return reply(interaction, card({
        title: 'السحوبات الشغالة',
        body: rows.length
          ? rows.map((g) => `\`#${g.id}\` **${g.prize}** - ${timestamp(g.ends_at, 'R')} - <#${g.channel_id}>`).join('\n')
          : 'مفيش سحوبات شغالة.',
      }));
    },
  },
];

export default {
  name: 'giveaway',
  commands,

  async onButton(interaction, { client }) {
    const [action, id] = interaction.customId.split(':').slice(1);
    const giveaway = await one('SELECT * FROM giveaways WHERE id = $1', [Number(id)]);
    if (!giveaway) return fail(interaction, 'مش لاقي السحب', 'السحب ده مش موجود.');

    if (action === 'enter') {
      if (giveaway.ended) return fail(interaction, 'السحب خلص', 'مش ممكن تشارك بعد ما خلص.');
      const blocked = meetsRequirements(interaction.member, giveaway);
      if (blocked) return fail(interaction, 'مش مستوفي الشروط', blocked);
      if (giveaway.requirements?.level) {
        const row_ = await one('SELECT level FROM members WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, interaction.user.id]);
        if ((row_?.level ?? 0) < giveaway.requirements.level) {
          return fail(interaction, 'مستواك قليل', `محتاج تكون **المستوى ${giveaway.requirements.level}** على الأقل.`);
        }
      }
      const existing = await one('SELECT 1 FROM giveaway_entries WHERE giveaway_id = $1 AND user_id = $2', [giveaway.id, interaction.user.id]);
      if (existing) {
        await query('DELETE FROM giveaway_entries WHERE giveaway_id = $1 AND user_id = $2', [giveaway.id, interaction.user.id]);
        const { rows } = await query('SELECT count(*)::int AS n FROM giveaway_entries WHERE giveaway_id = $1', [giveaway.id]);
        return reply(interaction, card({ title: 'خرجت من السحب', body: `مشاركين دلوقتي: **${rows[0].n}**`, accent: brand.colors.muted }));
      }
      await query('INSERT INTO giveaway_entries (giveaway_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [giveaway.id, interaction.user.id]);
      const { rows } = await query('SELECT count(*)::int AS n FROM giveaway_entries WHERE giveaway_id = $1', [giveaway.id]);
      return reply(interaction, card({
        title: `${brand.emoji.gift} دخلت السحب`,
        body: `**${giveaway.prize}**\nمشاركين دلوقتي: **${rows[0].n}**\nبالتوفيق 🍀`,
        accent: brand.colors.success,
      }));
    }

    if (action === 'entries') {
      const rows = await many('SELECT user_id FROM giveaway_entries WHERE giveaway_id = $1', [giveaway.id]);
      return reply(interaction, card({
        title: `مشاركين: ${rows.length}`,
        body: rows.slice(0, 40).map((r) => `<@${r.user_id}>`).join(', ') || 'لسه محدش شارك.',
      }));
    }
  },

  async onReady({ client }) {
    log.debug('giveaway system ready');
  },
};

/** Called by the scheduler: end every giveaway whose time is up. */
export async function tickGiveaways(client) {
  const rows = await many("SELECT * FROM giveaways WHERE ended = false AND ends_at <= now() AND message_id <> 'pending'");
  for (const g of rows) {
    try {
      await finishGiveaway(client, g);
      log.info(`giveaway ${g.id} finished`);
    } catch (err) {
      log.error(`giveaway ${g.id} finish failed`, err.message);
    }
  }
}
