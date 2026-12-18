/**
 * Giveaway system (14).
 *
 * Owner-only creation. The card carries the prize, host, deadline, winner count
 * and the entry button with a live count. Requirements can include verified
 * invites and a server-size gate (the draw waits until the server is big enough).
 * The draw is seeded and auditable, winners are announced, and each winner gets a
 * private delivery ticket.
 */
import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { bannerAttachment } from '../../core/banners.js';
import { card, ok, fail, reply, row, button, payload, timestamp } from '../../core/ui.js';
import { getSection } from '../../db/guild-config.js';
import { one, query, many } from '../../db/pool.js';
import { parseDuration } from '../../core/time.js';
import { log } from '../../core/logger.js';
import { openTicketFor } from '../tickets/index.js';
import { newSeed, hashPool, pickWinners } from './draw.js';
import { snapshotInvites, attributeInvite, markLeft, countVerifiedInvites } from './invites.js';

const DAY = 86_400_000;

/** Giveaways are his alone: a hard owner check, not a role and not a UI filter. */
function ownerOnly(interaction) {
  if (interaction.guild?.ownerId === interaction.user.id) return true;
  fail(interaction, 'مش مسموح', 'إنشاء السحوبات وإنهاؤها لصاحب السيرفر بس.');
  return false;
}

const requirementList = (g) => {
  const req = [];
  if (g.requirements?.level) req.push(`مستوى ${g.requirements.level}+`);
  if (g.requirements?.role_id) req.push(`رتبة <@&${g.requirements.role_id}>`);
  if (g.requirements?.boosters_only) req.push('بوسترات بس');
  if (g.invite_required) req.push(`اعزم ${g.invite_required} صاحب (دعوة متأكدة)`);
  return req;
};

export function giveawayCard(g, entryCount, { state = 'active', winners = [], memberCount = null } = {}) {
  const req = requirementList(g);
  const gate =
    g.gate_members != null
      ? `🔓 السحب مشروط بوصول السيرفر **${g.gate_members}** عضو${
          memberCount == null ? '' : ` (دلوقتي **${memberCount}**)`
        }`
      : null;

  // DealerBot shape: banner, a GIVEAWAY headline, one icon per fact, and an
  // emoji-only entry button whose label is the live count.
  const facts = [
    `🎁 **الجايزة:** ${g.prize}`,
    `👑 **بواسطة:** <@${g.host_id}>`,
    `⏰ **ينتهي:** ${state === 'active' ? timestamp(g.ends_at, 'R') : timestamp(g.ends_at, 'f')}`,
    `🏆 **عدد الفايزين:** ${g.winners}`,
    `📌 **الشروط:** ${req.length ? req.join(' • ') : 'مفيش شروط'}${g.invite_required ? '' : ''}`,
    `🛡️ **الضمانات:** حساب أقدم من ${g.min_account_days} يوم • في السيرفر ${g.min_member_minutes} دقيقة+`,
    gate,
    state === 'active' ? `👥 **المشاركين:** ${entryCount}` : null,
    state === 'ended' ? `🥇 **الفايزين:** ${winners.length ? winners.map((w) => `<@${w}>`).join(' • ') : 'مفيش فايز'}` : null,
    state === 'cancelled' ? '🚫 **الحالة:** السحب اتلغى' : null,
  ].filter(Boolean);

  const buttons =
    state === 'active'
      ? [
          row(
            button(`give:enter:${g.id}`, `${entryCount}`, ButtonStyle.Primary, { emoji: '🎉' }),
            button(`give:entries:${g.id}`, 'المشاركين', ButtonStyle.Secondary, { emoji: '👥' }),
          ),
        ]
      : [];

  // DealerBot shape: banner on top, GIVEAWAY headline, one icon per fact, then
  // the entry row. Built by hand because the banner has to lead the card.
  const banner = bannerAttachment('giveaway');
  const container = new ContainerBuilder().setAccentColor(
    state === 'active' ? brand.colors.primary : state === 'ended' ? brand.colors.success : brand.colors.muted,
  );
  if (banner?.url) container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: banner.url } }));
  container.addTextDisplayComponents(
    new TextDisplayBuilder({ content: `## GIVEAWAY\n${g.description || `**${g.prize}**`}` }),
  );
  container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
  container.addTextDisplayComponents(new TextDisplayBuilder({ content: facts.join('\n') }));
  if (buttons.length) container.addActionRowComponents(...buttons);
  container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
  container.addTextDisplayComponents(
    new TextDisplayBuilder({ content: `-# ${brand.footer}${state !== 'active' ? ' • السحب مقفول' : ''}` }),
  );
  return container;
}

async function entryCount(giveawayId) {
  const r = await one('SELECT count(*)::int AS n FROM giveaway_entries WHERE giveaway_id = $1', [giveawayId]);
  return r?.n ?? 0;
}

/** Re-render the giveaway message so the entry count on the button stays live. */
async function refreshCard(client, giveaway, extra = {}) {
  if (!giveaway.message_id || giveaway.message_id === 'pending') return;
  const channel = await client.channels.fetch(giveaway.channel_id).catch(() => null);
  if (!channel?.isTextBased?.()) return;
  const message = await channel.messages.fetch(giveaway.message_id).catch(() => null);
  if (!message) return;
  const count = await entryCount(giveaway.id);
  const guild = await client.guilds.fetch(giveaway.guild_id).catch(() => null);
  await message
    .edit(payload(giveawayCard(giveaway, count, { state: giveaway.status ?? 'active', memberCount: guild?.memberCount ?? null, ...extra })))
    .catch(() => {});
}

/** Why this member cannot enter, or null when they can. */
async function entryBlocked(interaction, giveaway) {
  const member = interaction.member;
  const req = giveaway.requirements ?? {};
  if (req.role_id && !member.roles.cache.has(req.role_id)) return `محتاج رتبة <@&${req.role_id}>`;
  if (req.boosters_only && !member.premiumSince) return 'السحب للبوسترات بس';
  if (req.level) {
    const row_ = await one('SELECT level FROM members WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, interaction.user.id]);
    if ((row_?.level ?? 0) < req.level) return `محتاج تكون **المستوى ${req.level}** على الأقل.`;
  }
  if (giveaway.min_account_days) {
    const ageDays = (Date.now() - member.user.createdAt.getTime()) / DAY;
    if (ageDays < giveaway.min_account_days) return `حسابك لسه جديد: لازم يكون أقدم من **${giveaway.min_account_days} يوم** (حسابك ${Math.floor(ageDays)} يوم).`;
  }
  if (giveaway.min_member_minutes && member.joinedAt) {
    const mins = (Date.now() - member.joinedAt.getTime()) / 60_000;
    if (mins < giveaway.min_member_minutes) return `لسه داخل السيرفر قريب: لازم تكون معانا **${giveaway.min_member_minutes} دقيقة** على الأقل.`;
  }
  if (giveaway.invite_required) {
    const invites = await countVerifiedInvites(interaction.guildId, interaction.user.id, { minAccountDays: 7 });
    if (invites < giveaway.invite_required) return `محتاج **${giveaway.invite_required}** دعوة متأكدة (عندك ${invites}).`;
  }
  return null;
}

/** Entries that still qualify at draw time, re-checked against live member state. */
async function eligibleEntries(client, giveaway) {
  const rows = await many('SELECT user_id FROM giveaway_entries WHERE giveaway_id = $1', [giveaway.id]);
  const guild = await client.guilds.fetch(giveaway.guild_id).catch(() => null);
  if (!guild) return [];
  const eligible = [];
  for (const { user_id: userId } of rows) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member || member.user.bot) continue;
    if (giveaway.min_account_days && Date.now() - member.user.createdAt.getTime() < giveaway.min_account_days * DAY) continue;
    if (giveaway.min_member_minutes && member.joinedAt && Date.now() - member.joinedAt.getTime() < giveaway.min_member_minutes * 60_000) continue;
    if (giveaway.requirements?.role_id && !member.roles.cache.has(giveaway.requirements.role_id)) continue;
    if (giveaway.requirements?.boosters_only && !member.premiumSince) continue;
    if (giveaway.invite_required) {
      const invites = await countVerifiedInvites(guild.id, userId, { minAccountDays: 7 });
      if (invites < giveaway.invite_required) continue;
    }
    eligible.push(userId);
  }
  return eligible;
}

async function announceWinners(client, giveaway, winners, { reroll = false } = {}) {
  const channel = await client.channels.fetch(giveaway.channel_id).catch(() => null);
  if (!channel?.isTextBased?.()) return;
  await channel
    .send(
      payload(
        card({
          title: reroll ? `${brand.emoji.gift} سحب جديد` : `${brand.emoji.gift} خلص السحب`,
          body: winners.length
            ? `**الجائزة:** ${giveaway.prize}\n**الفايزين:** ${winners.map((w) => `<@${w}>`).join(' • ')}\nمبروك! اتفتح لكل فايز تكت تسليم في التذاكر.`
            : `**الجائزة:** ${giveaway.prize}\nمفيش مشاركين مستوفين الشروط، السحب محتاج إعادة.`,
          accent: winners.length ? brand.colors.success : brand.colors.warning,
        }),
      ),
    )
    .catch(() => {});
}

async function deliverTickets(client, giveaway, winners) {
  if (!winners.length) return [];
  const guild = await client.guilds.fetch(giveaway.guild_id).catch(() => null);
  if (!guild) return [];
  const opened = [];
  for (const userId of winners) {
    try {
      const { channel } = await openTicketFor(guild, {
        userId,
        typeId: 'reward',
        typeLabel: 'طلب مكافأة',
        subject: `تسليم جائزة: ${giveaway.prize}`,
        tag: 'giveaway',
      });
      await channel
        .send(
          payload(
            card({
              title: `${brand.emoji.gift} تسليم جائزة`,
              body: `<@${userId}> مبروك! كسبت **${giveaway.prize}** في السحب.\n<@${giveaway.host_id}> هيتواصل معاك هنا للتسليم.`,
              accent: brand.colors.success,
            }),
          ),
        )
        .catch(() => {});
      opened.push(channel.id);
    } catch (err) {
      log.error(`delivery ticket for ${userId} failed`, err.message);
    }
  }
  return opened;
}

async function runDraw(client, giveaway, { reroll = false } = {}) {
  const pool = await eligibleEntries(client, giveaway);
  const seed = newSeed();
  const winners = pickWinners(seed, pool, giveaway.winners);
  const poolHash = hashPool(pool);

  await query(
    `INSERT INTO giveaway_draws (giveaway_id, kind, seed, pool_hash, pool_size, winners)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [giveaway.id, reroll ? 'reroll' : 'draw', seed, poolHash, pool.length, winners],
  );
  if (!reroll) {
    await query("UPDATE giveaways SET ended = true, status = 'ended', drawn_at = now() WHERE id = $1", [giveaway.id]);
  }
  log.info(
    `giveaway ${giveaway.id} ${reroll ? 'reroll' : 'draw'} seed=${seed} pool=${pool.length} hash=${poolHash.slice(0, 12)} winners=${winners.join(',') || 'none'}`,
  );

  const updated = { ...giveaway, ended: true, status: reroll ? giveaway.status ?? 'ended' : 'ended' };
  await refreshCard(client, updated, { winners });
  await announceWinners(client, giveaway, winners, { reroll });
  const tickets = await deliverTickets(client, giveaway, winners);
  return { winners, seed, poolHash, poolSize: pool.length, tickets };
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('giveaway')
      .setDescription('نظام السحوبات (لصاحب السيرفر)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('start')
          .setDescription('بدء سحب جديد')
          .addStringOption((o) => o.setName('prize').setDescription('الجائزة').setRequired(true).setMaxLength(200))
          .addStringOption((o) => o.setName('duration').setDescription('المدة مثل 2h أو 1d').setRequired(true))
          .addIntegerOption((o) => o.setName('winners').setDescription('عدد الفايزين').setMinValue(1).setMaxValue(20))
          .addStringOption((o) => o.setName('description').setDescription('وصف قصير').setMaxLength(500))
          .addChannelOption((o) => o.setName('channel').setDescription('الروم (افتراضي: هدايا)').addChannelTypes(ChannelType.GuildText))
          .addIntegerOption((o) => o.setName('invites').setDescription('عدد الدعوات المطلوبة للمشاركة').setMinValue(0).setMaxValue(20))
          .addIntegerOption((o) => o.setName('gate_members').setDescription('السحب بيتم لما السيرفر يوصل العدد ده').setMinValue(0))
          .addIntegerOption((o) => o.setName('min_account_days').setDescription('أقل عمر للحساب بالأيام (افتراضي 7)').setMinValue(0).setMaxValue(365))
          .addIntegerOption((o) => o.setName('min_member_minutes').setDescription('أقل مدة في السيرفر بالدقايق (افتراضي 60)').setMinValue(0).setMaxValue(10080))
          .addIntegerOption((o) => o.setName('level').setDescription('أقل مستوى').setMinValue(0))
          .addRoleOption((o) => o.setName('role').setDescription('رتبة مطلوبة'))
          .addBooleanOption((o) => o.setName('boosters_only').setDescription('للبوسترات بس')),
      )
      .addSubcommand((s) =>
        s
          .setName('end')
          .setDescription('إنهاء السحب فورًا')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم السحب').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('reroll')
          .setDescription('سحب فايز جديد')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم السحب').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('cancel')
          .setDescription('إلغاء السحب')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم السحب').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('list').setDescription('السحوبات الشغالة')),
    async run(interaction) {
      if (!ownerOnly(interaction)) return;
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'start') {
        const ms = parseDuration(interaction.options.getString('duration'));
        if (!ms || ms < 30_000) return fail(interaction, 'مدة غير صالحة', 'أقل مدة 30 ثانية. مثال: `30m`, `2h`, `1d`.');
        const settings = await getSection(guildId, 'giveaways');
        const configured = settings.channel ?? settings.channelId;
        const channel =
          interaction.options.getChannel('channel') ??
          (configured ? interaction.guild.channels.cache.get(configured) : null) ??
          interaction.guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === 'هدايا') ??
          interaction.channel;
        const requirements = {
          level: interaction.options.getInteger('level') ?? undefined,
          role_id: interaction.options.getRole('role')?.id,
          boosters_only: interaction.options.getBoolean('boosters_only') ?? false,
        };
        const giveaway = await one(
          `INSERT INTO giveaways (guild_id, channel_id, message_id, prize, description, winners, host_id, requirements,
             ends_at, status, gate_members, invite_required, min_account_days, min_member_minutes)
           VALUES ($1,$2,'pending',$3,$4,$5,$6,$7,$8,'active',$9,$10,$11,$12) RETURNING *`,
          [
            guildId,
            channel.id,
            interaction.options.getString('prize'),
            interaction.options.getString('description'),
            interaction.options.getInteger('winners') ?? 1,
            interaction.user.id,
            requirements,
            new Date(Date.now() + ms),
            interaction.options.getInteger('gate_members') ?? null,
            interaction.options.getInteger('invites') ?? 0,
            interaction.options.getInteger('min_account_days') ?? settings.minAccountDays ?? 7,
            interaction.options.getInteger('min_member_minutes') ?? settings.minMemberMinutes ?? 60,
          ],
        );
        const message = await channel.send(payload(giveawayCard(giveaway, 0, { memberCount: interaction.guild.memberCount })));
        await query('UPDATE giveaways SET message_id = $2 WHERE id = $1', [giveaway.id, message.id]);
        await snapshotInvites(interaction.guild);
        return ok(
          interaction,
          'السحب بدأ',
          `**${giveaway.prize}** - بينتهي ${timestamp(giveaway.ends_at, 'R')}\n**رقم السحب:** ${giveaway.id}\nالروم: <#${channel.id}>`,
        );
      }

      const id = interaction.options.getInteger('id');
      const giveaway = await one('SELECT * FROM giveaways WHERE id = $1 AND guild_id = $2', [id, guildId]);
      if (!giveaway) return fail(interaction, 'مش لاقي السحب', 'مفيش سحب بالرقم ده.');

      if (sub === 'cancel') {
        if (giveaway.status === 'cancelled') return fail(interaction, 'ملغي', 'السحب ده ملغي بالفعل.');
        await query("UPDATE giveaways SET status = 'cancelled', ended = true WHERE id = $1", [giveaway.id]);
        const updated = { ...giveaway, status: 'cancelled', ended: true };
        await refreshCard(interaction.client, updated);
        return ok(interaction, 'السحب اتلغى', `**${giveaway.prize}** - مفيش فايزين، السحب اتقفل.`);
      }

      if (sub === 'end' || sub === 'reroll') {
        await interaction.deferReply({ ephemeral: true });
        const result = await runDraw(interaction.client, giveaway, { reroll: sub === 'reroll' });
        return reply(
          interaction,
          card({
            title: sub === 'reroll' ? 'تم السحب من جديد' : 'السحب خلص',
            body: [
              result.winners.length ? `**الفايزين:** ${result.winners.map((w) => `<@${w}>`).join(' • ')}` : 'مفيش مشاركين مستوفين الشروط.',
              `**داخل السحب:** ${result.poolSize}`,
              `**Seed:** \`${result.seed}\`\n**Pool hash:** \`${result.poolHash.slice(0, 24)}…\``,
              result.tickets.length ? `**تكتات التسليم:** ${result.tickets.map((c) => `<#${c}>`).join(' ')}` : null,
            ]
              .filter(Boolean)
              .join('\n'),
            accent: brand.colors.success,
          }),
        );
      }

      const rows = await many("SELECT * FROM giveaways WHERE guild_id = $1 AND status = 'active' ORDER BY ends_at ASC", [guildId]);
      return reply(
        interaction,
        card({
          title: 'السحوبات الشغالة',
          body: rows.length
            ? rows.map((g) => `\`#${g.id}\` **${g.prize}** - ${timestamp(g.ends_at, 'R')} - <#${g.channel_id}>`).join('\n')
            : 'مفيش سحوبات شغالة.',
        }),
      );
    },
  },
];

export default {
  name: 'giveaway',
  aliases: ['give'],
  commands,

  async onReady({ client }) {
    for (const guild of client.guilds.cache.values()) await snapshotInvites(guild);
    log.debug('giveaway system ready');
  },

  async onMemberAdd(member) {
    await attributeInvite(member.guild, member);
  },

  async onMemberRemove(member) {
    await markLeft(member.guild.id, member.id);
  },

  async onButton(interaction, { client }) {
    // Ack inside the 3s window: the entry path edits the card and hits the DB.
    if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ ephemeral: true }).catch(() => {});
    const [action, id] = interaction.customId.split(':').slice(1);
    const giveaway = await one('SELECT * FROM giveaways WHERE id = $1', [Number(id)]);
    if (!giveaway) return fail(interaction, 'مش لاقي السحب', 'السحب ده مش موجود.');

    if (action === 'enter') {
      if (giveaway.status !== 'active') return fail(interaction, 'السحب مقفول', 'مش ممكن تشارك بعد ما السحب خلص أو اتلغى.');
      const blocked = await entryBlocked(interaction, giveaway);
      if (blocked) return fail(interaction, 'مش مستوفي الشروط', blocked);

      const existing = await one('SELECT 1 FROM giveaway_entries WHERE giveaway_id = $1 AND user_id = $2', [giveaway.id, interaction.user.id]);
      if (existing) {
        await query('DELETE FROM giveaway_entries WHERE giveaway_id = $1 AND user_id = $2', [giveaway.id, interaction.user.id]);
        const count = await entryCount(giveaway.id);
        await refreshCard(client, giveaway);
        return reply(interaction, card({ title: 'خرجت من السحب', body: `مشاركين دلوقتي: **${count}**`, accent: brand.colors.muted }));
      }
      await query('INSERT INTO giveaway_entries (giveaway_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [giveaway.id, interaction.user.id]);
      const count = await entryCount(giveaway.id);
      await refreshCard(client, giveaway);
      return reply(
        interaction,
        card({
          title: `${brand.emoji.gift} دخلت السحب`,
          body: `**${giveaway.prize}**\nمشاركين دلوقتي: **${count}**\nبالتوفيق 🍀`,
          accent: brand.colors.success,
        }),
      );
    }

    if (action === 'entries') {
      const rows = await many('SELECT user_id FROM giveaway_entries WHERE giveaway_id = $1 LIMIT 40', [giveaway.id]);
      const count = await entryCount(giveaway.id);
      return reply(
        interaction,
        card({
          title: `مشاركين: ${count}`,
          body: rows.map((r) => `<@${r.user_id}>`).join(' ') || 'لسه محدش شارك.',
        }),
      );
    }
  },
};

/** Called by the scheduler: draw every giveaway whose time is up and gate is met. */
export async function tickGiveaways(client) {
  const rows = await many(
    "SELECT * FROM giveaways WHERE status = 'active' AND ends_at <= now() AND message_id <> 'pending'",
  );
  for (const giveaway of rows) {
    try {
      const guild = await client.guilds.fetch(giveaway.guild_id).catch(() => null);
      if (!guild) continue;
      if (giveaway.gate_members != null && guild.memberCount < giveaway.gate_members) {
        // Gate not met: keep the card honest about the current size, do not draw.
        await refreshCard(client, giveaway);
        continue;
      }
      await runDraw(client, giveaway);
      log.info(`giveaway ${giveaway.id} finished`);
    } catch (err) {
      log.error(`giveaway ${giveaway.id} finish failed`, err.message);
    }
  }
}
