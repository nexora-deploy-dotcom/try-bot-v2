import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ButtonStyle,
  ButtonBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  AttachmentBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  SeparatorSpacingSize,
} from 'discord.js';
import { brand, defaultGuildConfig } from '../../core/brand.js';
import { bannerAttachment } from '../../core/banners.js';
import { card, ok, fail, reply, row, button, select, payload } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { one, query, many } from '../../db/pool.js';
import { log } from '../../core/logger.js';

const fmt = (n) => `#${String(n).padStart(4, '0')}`;

function bannerContainer(kind, build) {
  const banner = bannerAttachment(kind);
  const container = new ContainerBuilder().setAccentColor(brand.colors.primary);
  build(container, banner?.url ?? null);
  return { components: [container], flags: payload().flags };
}

async function nextNumber(guildId) {
  const row = await one(
    `INSERT INTO ticket_counters (guild_id, next_number) VALUES ($1, 2)
     ON CONFLICT (guild_id) DO UPDATE SET next_number = ticket_counters.next_number + 1
     RETURNING next_number - 1 AS number`,
    [guildId],
  );
  return row.number;
}

async function ticketFor(channelId) {
  return one("SELECT * FROM tickets WHERE channel_id = $1 AND status <> 'deleted' ORDER BY id DESC LIMIT 1", [channelId]);
}

/**
 * The people who can be pulled into a ticket: the administration, never general
 * members. Server owner, admins/manage-channels holders, and the ticket staff role.
 */
function isTicketStaffMember(member, guild, staffRoleId) {
  if (!member || member.user?.bot) return false;
  if (member.id === guild.ownerId) return true;
  if (member.permissions?.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions?.has(PermissionFlagsBits.ManageChannels)) return true;
  return Boolean(staffRoleId && member.roles?.cache?.has(staffRoleId));
}

function ticketButtons(ticket) {
  // The card carries the two decisions that matter: give the ticket back or close it.
  // Every other action lives on the channel's top panel (see ticketActionsPanel).
  if (ticket.status === 'open') {
    return [
      row(
        button('ticket:unclaim', 'إلغاء الاستلام', ButtonStyle.Secondary, { emoji: '↩️', disabled: !ticket.claimed_by }),
        button('ticket:close', 'إغلاق', ButtonStyle.Danger, { emoji: '🔒' }),
      ),
    ];
  }
  return [
    row(
      button('ticket:reopen', 'إعادة فتح', ButtonStyle.Success, { emoji: '🔓' }),
      button('ticket:transcript', 'ترانسكريبت', ButtonStyle.Secondary, { emoji: '📄' }),
      button('ticket:delete', 'حذف التكت', ButtonStyle.Danger, { emoji: '🗑️' }),
    ),
  ];
}

/** Everything else lives here, pinned as the first message of the ticket channel. */
export function ticketActionsPanel(ticket) {
  return card({
    title: 'أوامر التكت',
    body: 'كل أوامر التكت في مكان واحد فوق. الإغلاق والاستلام من كارت التكت تحت.',
    rows: [
      row(
        button('ticket:claim', ticket.claimed_by ? 'مستلمة' : 'استلام', ButtonStyle.Success, { emoji: '🙋', disabled: Boolean(ticket.claimed_by) }),
        button('ticket:add', 'إضافة شخص', ButtonStyle.Primary, { emoji: '➕' }),
        button('ticket:rename', 'تعديل اسم التكت', ButtonStyle.Secondary, { emoji: '✏️' }),
        button('ticket:transcript', 'ترانسكريبت', ButtonStyle.Secondary, { emoji: '📄' }),
        button('ticket:delete', 'حذف التكت', ButtonStyle.Danger, { emoji: '🗑️' }),
      ),
    ],
    accent: brand.colors.soft,
    footer: brand.footer,
  });
}

/** The persistent closing footer the reference has at the bottom of the channel. */
export function ticketFooter(guild) {
  const commands = guild?.channels?.cache?.find((c) => c.name?.includes('الأوامر'));
  const url = commands ? `https://discord.com/channels/${guild.id}/${commands.id}` : 'https://discord.com/channels/@me';
  return card({
    title: 'خلصت قراية؟',
    body: `شوف باقي الأوامر والرومات من <#${commands?.id ?? ''}>.`,
    rows: [row(button('ticket:noop', 'الأوامر', ButtonStyle.Link, { url }))],
    accent: brand.colors.primary,
  });
}

export function ticketCard(ticket, guild) {
  const typeId = ticket.type ?? 'support';
  const type = defaultGuildConfig.tickets.types.find((t) => t.id === typeId)?.label ?? typeId;
  return card({
    title: `تكت رقم ${String(ticket.number).padStart(4, '0')}`,
    body: 'لمساعدتك، يرجى ذكر سبب فتح التذكرة وانتظار رد طاقم الدعم الفني في أسرع وقت.\nيرجى عدم الإزعاج بالمنشن لمساعدتك بشكل أسرع.',
    fields: [
      `**النوع:** ${type}`,
      `**صاحب التذكرة:** <@${ticket.user_id}>`,
      ticket.claimed_by ? `**المسؤول:** <@${ticket.claimed_by}>` : '**المسؤول:** لسه محدش استلم',
      `**الحالة:** ${ticket.status === 'open' ? '🟢 مفتوحة' : '🔴 مقفولة'}`,
    ],
    rows: ticketButtons(ticket),
    rowsFirst: true,
    footer: `${brand.footer} - ${guild?.name ?? ''}`,
  });
}

/** Keep the pinned panel and the card in step with the ticket row. */
async function refreshTicketViews(channel, ticket, guild) {
  const botId = channel.client?.user?.id;
  const msgs = await channel.messages.fetch({ limit: 50 }).catch(() => null);
  if (!msgs) return;
  for (const m of msgs.values()) {
    if (m.author?.id !== botId) continue;
    const flat = JSON.stringify(m.components ?? []);
    if (flat.includes('ticket:close')) await m.edit(payload(ticketCard(ticket, guild))).catch(() => {});
    else if (flat.includes('ticket:claim')) await m.edit(payload(ticketActionsPanel(ticket))).catch(() => {});
  }
}

async function buildTranscript(channel, ticket) {
  const collected = [];
  let lastId = null;
  for (let i = 0; i < 20; i++) {
    const options = { limit: 100 };
    if (lastId) options.before = lastId;
    const batch = await channel.messages.fetch(options).catch(() => null);
    if (!batch || batch.size === 0) break;
    collected.push(...batch.values());
    lastId = batch.last().id;
    if (batch.size < 100) break;
  }
  collected.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines = collected.map((m) => {
    const time = new Date(m.createdTimestamp).toISOString().replace('T', ' ').slice(0, 16);
    const files = m.attachments.size ? ` [${m.attachments.size} attachment(s)]` : '';
    return `<div class="m"><span class="t">${time}</span> <b>${esc(m.author.tag)}</b>: ${esc(m.content)}${files}</div>`;
  });
  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${fmt(ticket.number)}</title>
<style>body{font-family:system-ui,'Segoe UI',Tahoma,sans-serif;background:#0b1b3a;color:#eaf1ff;padding:28px;line-height:1.7}
h1{color:#8fc0ff;font-size:22px}.m{padding:8px 0;border-bottom:1px solid #1e3358}.t{color:#7f9ac4;font-size:12px;margin-inline-end:8px}
b{color:#9fd0ff}</style></head><body>
<h1>${brand.name} - ${fmt(ticket.number)} - ${esc(ticket.type)}</h1>
<p>صاحب التذكرة: ${esc(ticket.user_id)} - الحالة: ${esc(ticket.status)} - ${collected.length} رسالة</p>
${lines.join('\n')}</body></html>`;
  return { html, count: collected.length };
}

const DEFAULT_APPLY_QUESTIONS = [
  'اسمك وسنك؟',
  'امتى بتكون متاح يوميًا؟',
  'ليه عايز تنضم لفريق الإدارة؟',
  'إيه خبرتك السابقة في إدارة السيرفرات؟',
  'إيه اللي هتضيفه للسيرفر؟',
];

/** Create the private numbered channel plus its tickets row. */
async function createTicketChannelFor(guild, settings, type, { userId, tag, subject = null, number = null }) {
  const ticketNumber = number ?? (await nextNumber(guild.id));
  const parent = settings.categoryId ? guild.channels.cache.get(settings.categoryId) : null;
  const staffRole = settings.staffRoleId ? guild.roles.cache.get(settings.staffRoleId) : null;

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: userId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    },
  ];
  if (staffRole) {
    overwrites.push({
      id: staffRole.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageMessages,
      ],
    });
  }

  const channel = await guild.channels.create({
    name: `ticket-${String(ticketNumber).padStart(4, '0')}`,
    type: ChannelType.GuildText,
    parent: parent ?? undefined,
    topic: `تذكرة ${fmt(ticketNumber)} - ${type.label} - ${tag}`,
    permissionOverwrites: overwrites,
  });

  const ticket = await one(
    `INSERT INTO tickets (guild_id, number, channel_id, user_id, type, subject)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [guild.id, ticketNumber, channel.id, userId, type.id, subject],
  );

  return { channel, ticket, number: ticketNumber };
}

async function createTicketChannel(interaction, settings, type, opts = {}) {
  return createTicketChannelFor(interaction.guild, settings, type, {
    userId: interaction.user.id,
    tag: interaction.user.tag,
    ...opts,
  });
}

/**
 * Open a ticket from outside the ticket system (the giveaway delivery tickets use
 * this): same numbering, same private channel shape, same card.
 */
export async function openTicketFor(guild, { userId, typeId = 'support', typeLabel = 'دعم فني', subject = null, tag = 'TRY BOT' }) {
  const settings = await getSection(guild.id, 'tickets');
  const type = settings.types?.find((t) => t.id === typeId) ?? { id: typeId, label: typeLabel };
  const { channel, ticket } = await createTicketChannelFor(guild, settings, type, { userId, tag, subject });
  const panel = await channel.send(payload(ticketActionsPanel(ticket))).catch(() => null);
  await panel?.pin().catch(() => {});
  await channel.send(payload(ticketCard(ticket, guild))).catch(() => {});
  await channel.send(payload(ticketFooter(guild))).catch(() => {});
  return { channel, ticket };
}

async function logTicket(guild, settings, ticket, type, user) {
  const logChannel = settings.logChannelId ? guild.channels.cache.get(settings.logChannelId) : null;
  if (!logChannel?.isTextBased()) return;
  await logChannel
    .send(payload(card({
      title: `تذكرة جديدة ${fmt(ticket.number)}`,
      body: `**العضو:** <@${user.id}>\n**النوع:** ${type.label}\n**الروم:** <#${ticket.channel_id}>`,
      accent: brand.colors.primary,
    })))
    .catch(() => {});
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('ticket')
      .setDescription('نظام التذاكر')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
      .addSubcommand((s) =>
        s
          .setName('setup')
          .setDescription('إنشاء لوحة التذاكر')
          .addChannelOption((o) => o.setName('channel').setDescription('روم اللوحة').addChannelTypes(ChannelType.GuildText).setRequired(true))
          .addChannelOption((o) => o.setName('category').setDescription('كاتيجوري التذاكر').addChannelTypes(ChannelType.GuildCategory).setRequired(true))
          .addRoleOption((o) => o.setName('staff').setDescription('رتبة فريق الدعم').setRequired(true))
          .addChannelOption((o) => o.setName('log').setDescription('روم سجل التذاكر').addChannelTypes(ChannelType.GuildText)),
      )
      .addSubcommand((s) => s.setName('panel').setDescription('إعادة إرسال لوحة التذاكر'))
      .addSubcommand((s) =>
        s
          .setName('close')
          .setDescription('إغلاق التذكرة الحالية')
          .addStringOption((o) => o.setName('reason').setDescription('سبب الإغلاق')),
      )
      .addSubcommand((s) => s.setName('stats').setDescription('إحصائيات التذاكر')),
    async run(interaction) {
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'setup') {
        if (!(await requirePerm(interaction, { adminOnly: true }))) return;
        const channel = interaction.options.getChannel('channel');
        const category = interaction.options.getChannel('category');
        const staff = interaction.options.getRole('staff');
        const logChannel = interaction.options.getChannel('log');
        await setSection(guildId, 'tickets', {
          enabled: true,
          categoryId: category.id,
          staffRoleId: staff.id,
          logChannelId: logChannel?.id ?? null,
          panelChannelId: channel.id,
        });
        const settings = await getSection(guildId, 'tickets');
        await channel.send(panelCard(settings));
        return ok(interaction, 'اللوحة جاهزة', `التذاكر هتتفتح في كاتيجوري **${category.name}** وفريق الدعم **${staff.name}**.`);
      }

      if (sub === 'panel') {
        if (!(await requirePerm(interaction, { adminOnly: true }))) return;
        const settings = await getSection(guildId, 'tickets');
        await interaction.channel.send(panelCard(settings));
        return ok(interaction, 'تم', 'اللوحة اتبعتت.');
      }

      if (sub === 'close') {
        const ticket = await ticketFor(interaction.channelId);
        if (!ticket) return fail(interaction, 'مش تذكرة', 'الروم ده مش تذكرة.');
        const reason = interaction.options.getString('reason') ?? 'بدون سبب';
        await closeTicket(interaction, ticket, reason);
        return;
      }

      if (sub === 'stats') {
        const rows = await many(
          `SELECT status, count(*)::int AS n FROM tickets WHERE guild_id = $1 GROUP BY status`,
          [guildId],
        );
        const open = rows.find((r) => r.status === 'open')?.n ?? 0;
        const closed = rows.find((r) => r.status === 'closed')?.n ?? 0;
        const total = rows.reduce((a, r) => a + r.n, 0);
        return reply(interaction, card({
          title: 'إحصائيات التذاكر',
          body: `**المفتوحة:** ${open}\n**المقفولة:** ${closed}\n**الإجمالي:** ${total}`,
        }));
      }
    },
  },
];

function panelCard(settings) {
  const types = settings.types ?? [];
  return bannerContainer('ticket', (container, imageUrl) => {
    if (!imageUrl) container.addTextDisplayComponents(new TextDisplayBuilder({ content: '## الدعم الفني' }));
    if (imageUrl) {
      container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: imageUrl } }));
    }
    container.addTextDisplayComponents(
      new TextDisplayBuilder({ content: '### هنا تذكرة الدعم الفني لمساعدتك\n-# فريق الدعم جاهز يساعدك في أسرع وقت 🎧' }),
    );
    container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
    container.addTextDisplayComponents(
      new TextDisplayBuilder({ content: 'يرجى اختيار القسم المناسب لمساعدتك بأفضل شكل 👇' }),
    );
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('ticket:create')
          .setPlaceholder('اختر نوع التكت...')
          .addOptions(
            types.slice(0, 25).map((t) => ({
              label: t.label.slice(0, 100),
              value: t.id,
              description: t.description?.slice(0, 100),
              emoji: t.emoji,
            })),
          ),
      ),
    );
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket:rules').setLabel('القوانين').setStyle(ButtonStyle.Secondary).setEmoji('📜'),
      ),
    );
    container.addTextDisplayComponents(new TextDisplayBuilder({ content: `-# ${brand.footer}` }));
  });
}

async function closeTicket(interaction, ticket, reason) {
  const channel = interaction.channel;
  await query("UPDATE tickets SET status = 'closed', closed_at = now(), closed_by = $2 WHERE id = $1", [ticket.id, interaction.user.id]);
  const updated = { ...ticket, status: 'closed' };
  await channel.permissionOverwrites.edit(ticket.user_id, { SendMessages: false }).catch(() => {});
  // the channel keeps its plain ticket-<number> name when it closes
  await channel.send(payload(card({
    title: `${brand.emoji.check} التذكرة اتقفلت`,
    body: `**بواسطة:** <@${interaction.user.id}>\n**السبب:** ${reason}`,
    rows: ticketButtons(updated),
    accent: brand.colors.muted,
  })));
  const settings = await getSection(interaction.guildId, 'tickets');
  const logChannel = settings.logChannelId ? interaction.guild.channels.cache.get(settings.logChannelId) : null;
  if (logChannel?.isTextBased()) {
    const { html, count } = await buildTranscript(channel, ticket);
    await logChannel
      .send({
        content: `تذكرة ${fmt(ticket.number)} اتقفلت - ${count} رسالة - <@${ticket.user_id}>`,
        files: [new AttachmentBuilder(Buffer.from(html, 'utf8'), { name: `ticket-${ticket.number}.html` })],
      })
      .catch(() => {});
  }
  await query('UPDATE tickets SET transcript = $2 WHERE id = $1', [ticket.id, `closed by ${interaction.user.tag}: ${reason}`]);
}

export default {
  name: 'tickets',
  aliases: ['ticket'],
  commands,

  async onSelect(interaction) {
    // Acknowledge first: a cold host plus a couple of Neon round-trips blows the
    // 3-second window. The apply flow keeps its modal (a modal cannot follow a defer).
    const selectedType = interaction.values?.[0];
    if (interaction.customId === 'ticket:create' && selectedType !== 'apply' && !interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
    }
    if (interaction.customId === 'ticket:add_user') {
      const ticket = await ticketFor(interaction.channelId);
      if (!ticket) return fail(interaction, 'مش تذكرة', 'الروم ده مش تذكرة.');
      const settings = await getSection(interaction.guildId, 'tickets');
      const isStaff =
        interaction.member.permissions.has(PermissionFlagsBits.ManageChannels) ||
        (settings.staffRoleId && interaction.member.roles.cache.has(settings.staffRoleId));
      if (!isStaff) return fail(interaction, 'مش مسموح', 'إضافة شخص للتكت لفريق الدعم.');
      const added = [];
      const rejected = [];
      for (const id of interaction.values.slice(0, 5)) {
        const member = await interaction.guild.members.fetch(id).catch(() => null);
        if (!isTicketStaffMember(member, interaction.guild, settings.staffRoleId)) {
          rejected.push(`<@${id}>`);
          continue;
        }
        const done = await interaction.channel.permissionOverwrites
          .edit(
            id,
            {
              ViewChannel: true,
              SendMessages: true,
              ReadMessageHistory: true,
              AttachFiles: true,
            },
            { reason: `Added to ticket-${ticket.number} by ${interaction.user.tag}` },
          )
          .then(() => true)
          .catch(() => false);
        if (done) added.push(`<@${id}>`);
        else rejected.push(`<@${id}>`);
      }
      return reply(
        interaction,
        card({
          title: added.length ? 'اتضافوا للتكت' : 'مفيش حد اتضاف',
          body: [
            added.length ? `${added.join(' - ')}\nبقى عندهم صلاحية يشوفوا ويكتبوا في التكت.` : 'مفيش حد اتضاف.',
            rejected.length ? `اترفضوا (مش من فريق الدعم): ${rejected.join(' - ')}` : null,
          ]
            .filter(Boolean)
            .join('\n'),
          accent: added.length ? brand.colors.success : brand.colors.danger,
        }),
      );
    }
    if (interaction.customId !== 'ticket:create') return;
    const guild = interaction.guild;
    const settings = await getSection(guild.id, 'tickets');
    if (!settings.enabled) return fail(interaction, 'التذاكر مقفولة', 'نظام التذاكر متوقف حاليًا.');

    const blacklisted = await one('SELECT 1 FROM ticket_blacklist WHERE guild_id = $1 AND user_id = $2', [guild.id, interaction.user.id]);
    if (blacklisted) return fail(interaction, 'ممنوع', 'مش مسموحلك تفتح تذاكر. كلّم الإدارة.');

    const existing = await one(
      "SELECT * FROM tickets WHERE guild_id = $1 AND user_id = $2 AND status = 'open' LIMIT 1",
      [guild.id, interaction.user.id],
    );
    if (existing) {
      // A channel deleted by hand leaves the row open and locks the member out
      // of the panel forever. Self-heal instead of blocking.
      const alive = await guild.channels.fetch(existing.channel_id).catch(() => null);
      if (alive) return fail(interaction, 'عندك تذكرة مفتوحة', `تذكرتك المفتوحة: <#${existing.channel_id}>`);
      await query("UPDATE tickets SET status = 'deleted' WHERE id = $1", [existing.id]).catch(() => {});
      log.warn(`closed stale ticket ${existing.id} (channel ${existing.channel_id} is gone)`);
    }

    const type = settings.types?.find((t) => t.id === interaction.values[0]) ?? { id: 'support', label: 'دعم فني' };

    // "تقديم إدارة" goes through the application form first, so an accepted
    // applicant lands in the staff flow instead of a dead end.
    if (type.id === 'apply') {
      const form = await one('SELECT * FROM application_forms WHERE guild_id = $1 AND active ORDER BY id DESC LIMIT 1', [guild.id]);
      const questions = (form?.questions?.length ? form.questions.map((q) => q.q) : DEFAULT_APPLY_QUESTIONS).slice(0, 5);
      const modal = new ModalBuilder().setCustomId('ticket:apply_modal').setTitle('تقديم إدارة');
      for (const [i, q] of questions.entries()) {
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId(`q${i}`)
              .setLabel(q.slice(0, 45))
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(900),
          ),
        );
      }
      return interaction.showModal(modal);
    }

    if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ ephemeral: true });
    const { channel, ticket } = await createTicketChannel(interaction, settings, type);
    // Same shape as openTicketFor(): pinned actions panel, the card, then the footer.
    const panel = await channel.send(payload(ticketActionsPanel(ticket))).catch((e) => log.warn(`ticket panel failed: ${e.message}`));
    await panel?.pin().catch(() => {});
    await channel
      .send(payload(ticketCard(ticket, guild)))
      .catch((e) => log.warn(`ticket card failed: ${e.message}`));
    await channel.send(payload(ticketFooter(guild))).catch((e) => log.warn(`ticket footer failed: ${e.message}`));
    await reply(interaction, card({
      title: `${brand.emoji.check} تذكرتك اتفتحت`,
      body: `التذكرة: <#${channel.id}>\nالرقم: ${fmt(ticket.number)}`,
      accent: brand.colors.success,
    }));
    await logTicket(guild, settings, ticket, type, interaction.user);
  },

  async onButton(interaction) {
    const action = interaction.customId.split(':')[1];
    // These answer straight away (a modal or a static card) and cannot follow a defer.
    const skipDefer = new Set(['rename', 'rules']);
    if (!skipDefer.has(action) && !interaction.deferred && !interaction.replied) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
    }

    if (action === 'rules') {
      return interaction.reply(bannerContainer('rules', (container, imageUrl) => {
        if (!imageUrl) container.addTextDisplayComponents(new TextDisplayBuilder({ content: '## قوانين التذاكر' }));
        if (imageUrl) {
          container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: imageUrl } }));
        }
        container.addTextDisplayComponents(
          new TextDisplayBuilder({
            content: [
              '**1.** افتح تذكرة واحدة بس في نفس الوقت.',
              '**2.** اكتب سبب فتح التذكرة بوضوح من أول رسالة.',
              '**3.** ممنوع منشن الإدارة أكثر من مرة، الرد بيجي في أقرب وقت.',
              '**4.** ممنوع الإساءة أو السبام داخل التذاكر.',
              '**5.** التذكرة بتتقفل لو صاحبها سابها أكتر من 24 ساعة.',
              '**6.** اللي يفتح تذاكر وهمية بيتعرض للمنع من النظام.',
            ].join('\n'),
          }),
        );
        container.addTextDisplayComponents(new TextDisplayBuilder({ content: `-# ${brand.footer}` }));
      }));
    }

    const ticket = await ticketFor(interaction.channelId);
    if (!ticket) return fail(interaction, 'مش تذكرة', 'الروم ده مش تذكرة.');
    const settings = await getSection(interaction.guildId, 'tickets');
    const isStaff =
      interaction.member.permissions.has(PermissionFlagsBits.ManageChannels) ||
      (settings.staffRoleId && interaction.member.roles.cache.has(settings.staffRoleId));
    const isOwner = interaction.user.id === ticket.user_id;

    if (action === 'claim') {
      if (!isStaff) return fail(interaction, 'مش مسموح', 'الاستلام لفريق الدعم بس.');
      if (ticket.claimed_by) return fail(interaction, 'مسحوبة', `التذكرة دي مسحوبة بـ <@${ticket.claimed_by}>.`);
      await query('UPDATE tickets SET claimed_by = $2 WHERE id = $1', [ticket.id, interaction.user.id]);
      if (settings.staffRoleId) {
        await interaction.channel.permissionOverwrites
          .edit(settings.staffRoleId, { ViewChannel: false }, { reason: 'Ticket claimed' })
          .catch(() => {});
      }
      await interaction.channel.permissionOverwrites
        .edit(interaction.user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true })
        .catch(() => {});
      const claimCard = payload(card({
        title: 'استلام التكت',
        body: `لقد تم استلام هذه التكت من قبل <@${interaction.user.id}> / ${interaction.member?.displayName ?? interaction.user.username}`,
        accent: brand.colors.success,
      }));
      const claimMessage = await interaction.channel.send(claimCard).catch(() => null);
      await claimMessage?.pin().catch(() => {});
      ticket.claimed_by = interaction.user.id;
      await refreshTicketViews(interaction.channel, ticket, interaction.guild);
      return reply(interaction, card({
        title: 'التكت في إيدك',
        body: `**<@${interaction.user.id}>** مسؤول التكت دي دلوقتي.\nباقي الفريق مش هيشوفها غير لو ضفتهم بـ «إضافة شخص».`,
        accent: brand.colors.success,
      }));
    }

    if (action === 'unclaim') {
      if (!isStaff) return fail(interaction, 'مش مسموح', 'إلغاء الاستلام لفريق الدعم.');
      if (!ticket.claimed_by) return fail(interaction, 'مفيش استلام', 'التكت دي مش مسحوبة من حد.');
      await query('UPDATE tickets SET claimed_by = NULL WHERE id = $1', [ticket.id]);
      ticket.claimed_by = null;
      await refreshTicketViews(interaction.channel, ticket, interaction.guild);
      if (settings.staffRoleId) {
        await interaction.channel.permissionOverwrites
          .edit(settings.staffRoleId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true })
          .catch(() => {});
      }
      return reply(interaction, card({
        title: 'الاستلام اتلغى',
        body: 'التكت رجعت متاحة لكل فريق الدعم.',
        accent: brand.colors.muted,
      }), { ephemeral: false });
    }

    if (action === 'add') {
      if (!isStaff) return fail(interaction, 'مش مسموح', 'إضافة شخص للتكت لفريق الدعم.');
      if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ ephemeral: true });
      await interaction.guild.members.fetch().catch(() => {});
      const staff = [...interaction.guild.members.cache.values()]
        .filter(
          (m) =>
            isTicketStaffMember(m, interaction.guild, settings.staffRoleId) &&
            m.id !== interaction.user.id &&
            m.id !== ticket.user_id,
        )
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ar'))
        .slice(0, 25);
      if (!staff.length) {
        return reply(interaction, card({
          title: 'مفيش حد يتضاف',
          body: 'مفيش أعضاء في فريق الدعم (أو الإدارة) ينفعوا للضيف هنا. ظبط رتبة الدعم الأول.',
          accent: brand.colors.warning,
        }));
      }
      return reply(interaction, card({
        title: 'إضافة شخص للتكت',
        body: 'القائمة فيها فريق الدعم والإدارة بس. اختار واحد أو أكتر وبيتضافوا للتكت على طول.',
        rows: [
          new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId('ticket:add_user')
              .setPlaceholder('اختار من فريق الدعم...')
              .setMinValues(1)
              .setMaxValues(Math.min(5, staff.length))
              .addOptions(
                staff.map((m) => ({
                  label: m.displayName.slice(0, 100),
                  value: m.id,
                  description: m.user.username.slice(0, 100),
                })),
              ),
          ),
        ],
        accent: brand.colors.primary,
      }));
    }

    if (action === 'rename') {
      if (!isStaff) return fail(interaction, 'مش مسموح', 'التسمية لفريق الدعم.');
      const modal = new ModalBuilder().setCustomId('ticket:rename_modal').setTitle('تعديل اسم التكت');
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('name').setLabel('اسم الروم الجديد').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(90),
        ),
      );
      return interaction.showModal(modal);
    }

    if (action === 'transcript') {
      if (!interaction.deferred && !interaction.replied) await interaction.deferReply({ ephemeral: true });
      const { html, count } = await buildTranscript(interaction.channel, ticket);
      return interaction.editReply({
        content: `نسخة المحادثة (${count} رسالة)`,
        files: [new AttachmentBuilder(Buffer.from(html, 'utf8'), { name: `ticket-${ticket.number}.html` })],
      });
    }

    if (action === 'close') {
      if (!isStaff && !isOwner) return fail(interaction, 'مش مسموح', 'الإغلاق لفريق الدعم أو صاحب التذكرة.');
      await closeTicket(interaction, ticket, `أغلقتها بواسطة ${interaction.user.tag}`);
      return interaction.editReply({ content: 'التذكرة اتقفلت ✅' }).catch(() => {});
    }

    if (action === 'reopen') {
      if (!isStaff) return fail(interaction, 'مش مسموح', 'إعادة الفتح لفريق الدعم.');
      await query("UPDATE tickets SET status = 'open', closed_at = NULL WHERE id = $1", [ticket.id]);
      if (settings.staffRoleId) {
        await interaction.channel.permissionOverwrites
          .edit(settings.staffRoleId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true })
          .catch(() => {});
      }
      await interaction.channel.permissionOverwrites
        .edit(ticket.user_id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true })
        .catch(() => {});
      await interaction.channel.setName(`ticket-${String(ticket.number).padStart(4, '0')}`).catch(() => {});
      return reply(interaction, card({ title: 'التذكرة اتفتحت تاني', body: 'كمّلوا من هنا 👌', accent: brand.colors.success }), { ephemeral: false });
    }

    if (action === 'delete') {
      if (!isStaff) return fail(interaction, 'مش مسموح', 'حذف التكت لفريق الدعم بس.');
      const hint =
        ticket.status === 'open'
          ? 'التكت لسه مفتوح. خد «ترانسكريبت» الأول لو محتاج الرسائل، وبعدها أكّد الحذف.'
          : 'التكت مقفول. اتأكد إنك خدت «ترانسكريبت» قبل الحذف - الحذف مش بيترجع.';
      return reply(interaction, card({
        title: 'تأكيد حذف التكت',
        body: `**الروم:** <#${interaction.channelId}>\n${hint}`,
        rows: [
          row(
            button('ticket:delete_yes', 'تأكيد الحذف', ButtonStyle.Danger, { emoji: '🗑️' }),
            button('ticket:transcript', 'ترانسكريبت', ButtonStyle.Secondary, { emoji: '📄' }),
            button('ticket:delete_no', 'إلغاء', ButtonStyle.Secondary),
          ),
        ],
        accent: brand.colors.danger,
      }));
    }

    if (action === 'delete_no') {
      return reply(interaction, card({ title: 'اتلغى', body: 'مفيش حاجة اتمسحت.', accent: brand.colors.muted }));
    }

    if (action === 'delete_yes') {
      if (!isStaff) return fail(interaction, 'مش مسموح', 'حذف التكت لفريق الدعم بس.');
      await query("UPDATE tickets SET status = 'deleted' WHERE id = $1", [ticket.id]);
      await reply(interaction, card({ title: 'التكت هيتمسح', body: 'بعد 5 ثواني.', accent: brand.colors.danger }));
      setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
      return;
    }
  },

  async onModal(interaction) {
    const action = interaction.customId.split(':')[1];

    if (action === 'apply_modal') {
      const guild = interaction.guild;
      const settings = await getSection(guild.id, 'tickets');
      const form = await one('SELECT * FROM application_forms WHERE guild_id = $1 AND active ORDER BY id DESC LIMIT 1', [guild.id]);
      const questions = (form?.questions?.length ? form.questions.map((q) => q.q) : DEFAULT_APPLY_QUESTIONS).slice(0, 5);
      const answers = questions.map((q, i) => ({ q, a: interaction.fields.getTextInputValue(`q${i}`) }));
      const app = await one(
        'INSERT INTO applications (guild_id, form_id, user_id, answers) VALUES ($1,$2,$3,$4) RETURNING *',
        [guild.id, form?.id ?? null, interaction.user.id, JSON.stringify(answers)],
      );
      const type = settings.types?.find((t) => t.id === 'apply') ?? { id: 'apply', label: 'تقديم إدارة' };
      const { channel, ticket } = await createTicketChannel(interaction, settings, type, { subject: `application #${app.id}` });
      await query('UPDATE applications SET ticket_channel_id = $2 WHERE id = $1', [app.id, channel.id]);

      const answersBody = answers.map((a, i) => `**${i + 1}. ${a.q}**\n${a.a || '—'}`).join('\n\n');
      await channel.send(payload(card({
        title: `${brand.emoji.mail} تقديم إدارة - #${app.id}`,
        body: `**المتقدم:** <@${interaction.user.id}>\n**التذكرة:** ${fmt(ticket.number)}\n\n${answersBody.slice(0, 3200)}`,
        rows: [
          row(
            button(`app:accept:${app.id}`, 'قبول', ButtonStyle.Success, { emoji: '✅' }),
            button(`app:deny:${app.id}`, 'رفض', ButtonStyle.Danger, { emoji: '❌' }),
          ),
        ],
        footer: 'قبول التقديم بيضيف الرتبة ويحوّل التذكرة لمسار فريق الإدارة',
      })));
      await logTicket(guild, settings, ticket, type, interaction.user);
      return reply(interaction, card({
        title: `${brand.emoji.check} تقديمك وصل`,
        body: `تقديمك اتفتح في تذكرة: <#${channel.id}>\nرقم التقديم: \`#${app.id}\`\nهنراجعه ونرد عليك قريب.`,
        accent: brand.colors.success,
      }));
    }

    const ticket = await ticketFor(interaction.channelId);
    if (!ticket) return fail(interaction, 'مش تذكرة', 'الروم ده مش تذكرة.');

    if (action === 'add_modal') {
      const raw = interaction.fields.getTextInputValue('user_id').trim();
      const id = raw.replace(/[<@!>]/g, '');
      const member = await interaction.guild.members.fetch(id).catch(() => null);
      if (!member) return fail(interaction, 'مش لاقيه', 'مفيش عضو بالـ ID ده.');
      await interaction.channel.permissionOverwrites
        .edit(member.id, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
          AttachFiles: true,
        })
        .catch(() => {});
      return reply(interaction, card({
        title: 'اتضاف',
        body: `<@${member.id}> بقى شايف التذكرة ويقدر يكتب فيها.`,
        accent: brand.colors.success,
      }), { ephemeral: false });
    }

    if (action === 'rename_modal') {
      const name = interaction.fields.getTextInputValue('name').trim();
      await interaction.channel.setName(name.slice(0, 90)).catch(() => {});
      return reply(interaction, card({ title: 'الاسم اتغير', body: `الروم بقى **${name}**`, accent: brand.colors.success }), { ephemeral: false });
    }
  },
};
