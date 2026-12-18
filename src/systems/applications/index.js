import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  SeparatorSpacingSize,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply, row, button, payload, timestamp } from '../../core/ui.js';
import { bannerAttachment } from '../../core/banners.js';
import { ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, MediaGalleryBuilder } from 'discord.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection } from '../../db/guild-config.js';
import { one, query, many } from '../../db/pool.js';
import { log } from '../../core/logger.js';

const MAX_QUESTIONS = 5;

function questionsOf(form) {
  return (form.questions ?? []).slice(0, MAX_QUESTIONS);
}

function applicationCard(app, form) {
  const answers = (app.answers ?? [])
    .map((a, i) => `**${i + 1}. ${a.q}**\n${a.a || '—'}`)
    .join('\n\n');
  return card({
    title: `${brand.emoji.mail} تقديم ${form?.name ?? ''} - #${app.id}`,
    body: `**المتقدم:** <@${app.user_id}> \`${app.user_id}\`\n**التاريخ:** ${timestamp(app.created_at, 'f')}`,
    fields: [answers.slice(0, 3500)],
    rows: [
      row(
        button(`app:accept:${app.id}`, 'قبول', ButtonStyle.Success, { emoji: '✅' }),
        button(`app:deny:${app.id}`, 'رفض', ButtonStyle.Danger, { emoji: '❌' }),
      ),
    ],
    accent: brand.colors.primary,
    footer: `الحالة: ${app.status}`,
  });
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('apply')
      .setDescription('نظام التقديمات')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('setup')
          .setDescription('إنشاء نموذج تقديم')
          .addStringOption((o) => o.setName('name').setDescription('اسم التقديم (مثال: تقديم إداري)').setRequired(true).setMaxLength(80))
          .addStringOption((o) =>
            o.setName('questions').setDescription('الأسئلة مفصولة بـ | (بحد أقصى 5)').setRequired(true).setMaxLength(900),
          )
          .addChannelOption((o) => o.setName('review').setDescription('روم مراجعة التقديمات').addChannelTypes(ChannelType.GuildText).setRequired(true))
          .addRoleOption((o) => o.setName('role').setDescription('الرتبة اللي تتدّي عند القبول')),
      )
      .addSubcommand((s) =>
        s
          .setName('panel')
          .setDescription('إرسال لوحة التقديم')
          .addIntegerOption((o) => o.setName('form').setDescription('رقم النموذج').setRequired(true))
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true)),
      )
      .addSubcommand((s) => s.setName('list').setDescription('التقديمات المفتوحة'))
      .addSubcommand((s) =>
        s
          .setName('review')
          .setDescription('مراجعة تقديم برقمه')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم التقديم').setRequired(true)),
      ),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'setup') {
        const name = interaction.options.getString('name');
        const questions = interaction.options
          .getString('questions')
          .split('|')
          .map((q) => q.trim())
          .filter(Boolean)
          .slice(0, MAX_QUESTIONS);
        if (!questions.length) return fail(interaction, 'مفيش أسئلة', 'اكتب الأسئلة مفصولة بـ |');
        const review = interaction.options.getChannel('review');
        const role = interaction.options.getRole('role');
        const form = await one(
          `INSERT INTO application_forms (guild_id, name, questions, role_id, review_channel_id)
           VALUES ($1,$2,$3,$4,$5) RETURNING *`,
          [guildId, name, JSON.stringify(questions.map((q) => ({ q }))), role?.id ?? null, review.id],
        );
        return ok(interaction, 'النموذج جاهز', `**${name}** - رقم النموذج \`${form.id}\`\nالأسئلة: ${questions.length}\nالمراجعة في ${review}`);
      }

      if (sub === 'panel') {
        const form = await one('SELECT * FROM application_forms WHERE id = $1 AND guild_id = $2', [
          interaction.options.getInteger('form'),
          guildId,
        ]);
        if (!form) return fail(interaction, 'مش لاقي النموذج', 'مفيش نموذج بالرقم ده.');
        const channel = interaction.options.getChannel('channel');
        const banner = bannerAttachment('applications');
        const container = new ContainerBuilder().setAccentColor(brand.colors.primary);
        if (!banner) container.addTextDisplayComponents(new TextDisplayBuilder({ content: `## ${form.name}` }));
        if (banner) {
          container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: banner.url } }));
        }
        container.addTextDisplayComponents(
          new TextDisplayBuilder({ content: 'اضغط الزر تحت واملأ النموذج، وهنراجعه ونرد عليك في أقرب وقت.' }),
        );
        container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
        container.addTextDisplayComponents(
          new TextDisplayBuilder({ content: questionsOf(form).map((q, i) => `**${i + 1}.** ${q.q}`).join('\n') }),
        );
        container.addActionRowComponents(
          row(button(`app:open:${form.id}`, 'قدّم الآن', ButtonStyle.Primary, { emoji: '📝' })),
        );
        container.addTextDisplayComponents(new TextDisplayBuilder({ content: `-# ${brand.footer}` }));
        await channel.send({ components: [container], flags: 32768 });
        return ok(interaction, 'تم', `اللوحة اتبعتت في ${channel}.`);
      }

      if (sub === 'list') {
        const rows = await many(
          "SELECT a.*, f.name AS form_name FROM applications a LEFT JOIN application_forms f ON f.id = a.form_id WHERE a.guild_id = $1 AND a.status = 'pending' ORDER BY a.created_at DESC LIMIT 15",
          [guildId],
        );
        return reply(interaction, card({
          title: 'تقديمات قيد المراجعة',
          body: rows.length
            ? rows.map((a) => `\`#${a.id}\` <@${a.user_id}> - ${a.form_name ?? 'نموذج'} - ${timestamp(a.created_at, 'R')}`).join('\n')
            : 'مفيش تقديمات معلقة.',
        }));
      }

      if (sub === 'review') {
        const app = await one('SELECT * FROM applications WHERE id = $1 AND guild_id = $2', [
          interaction.options.getInteger('id'),
          guildId,
        ]);
        if (!app) return fail(interaction, 'مش لاقيه', 'مفيش تقديم بالرقم ده.');
        const form = await one('SELECT * FROM application_forms WHERE id = $1', [app.form_id]);
        return reply(interaction, applicationCard(app, form));
      }
    },
  },
];

export default {
  name: 'applications',
  aliases: ['app'],
  commands,

  async onButton(interaction) {
    const [action, idRaw] = interaction.customId.split(':').slice(1);

    if (action === 'open') {
      const form = await one('SELECT * FROM application_forms WHERE id = $1', [Number(idRaw)]);
      if (!form?.active) return fail(interaction, 'النموذج مقفول', 'التقديم ده مش متاح دلوقتي.');
      const pending = await one(
        "SELECT 1 FROM applications WHERE guild_id = $1 AND user_id = $2 AND status = 'pending'",
        [interaction.guildId, interaction.user.id],
      );
      if (pending) return fail(interaction, 'عندك تقديم مفتوح', 'استنى الرد على تقديمك الحالي الأول.');
      const modal = new ModalBuilder().setCustomId(`app:submit:${form.id}`).setTitle(form.name.slice(0, 45));
      for (const [i, q] of questionsOf(form).entries()) {
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId(`q${i}`)
              .setLabel(q.q.slice(0, 45))
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1000),
          ),
        );
      }
      return interaction.showModal(modal);
    }

    if (action === 'accept' || action === 'deny') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return fail(interaction, 'مش مسموح', 'المراجعة للإدارة بس.');
      }
      const app = await one('SELECT * FROM applications WHERE id = $1', [Number(idRaw)]);
      if (!app) return fail(interaction, 'مش لاقيه', 'التقديم مش موجود.');
      if (app.status !== 'pending') return fail(interaction, 'تمت المراجعة', `التقديم ده ${app.status} خلاص.`);
      const form = await one('SELECT * FROM application_forms WHERE id = $1', [app.form_id]);
      const status = action === 'accept' ? 'accepted' : 'denied';
      await query("UPDATE applications SET status = $2, reviewer_id = $3, decided_at = now() WHERE id = $1", [
        app.id, status, interaction.user.id,
      ]);

      const member = await interaction.guild.members.fetch(app.user_id).catch(() => null);
      if (status === 'accepted' && form?.role_id && member) {
        await member.roles.add(form.role_id, 'Application accepted').catch(() => {});
      }

      // Hand the accepted applicant into the staff flow through their ticket.
      if (app.ticket_channel_id) {
        const ticketChannel = await interaction.guild.channels.fetch(app.ticket_channel_id).catch(() => null);
        if (ticketChannel?.isTextBased()) {
          if (status === 'accepted') {
            await query("UPDATE tickets SET claimed_by = $2, status = 'open' WHERE channel_id = $1", [
              ticketChannel.id,
              interaction.user.id,
            ]);
            await ticketChannel
              .send(payload(card({
                title: '✅ التقديم اتقبل - مسار فريق الإدارة',
                body: [
                  `**المراجع:** <@${interaction.user.id}>`,
                  form?.role_id ? `**الرتبة:** <@&${form.role_id}>` : null,
                  'خطوات الانضمام: اقرا قوانين الفريق، اتعرّف على أدوات الإدارة، وخد أول مهمة من المسؤول.',
                ].filter(Boolean).join('\n'),
                accent: brand.colors.success,
                footer: brand.footer,
              })))
              .catch(() => {});
          } else {
            await ticketChannel
              .send(payload(card({
                title: '❌ التقديم اترفض',
                body: `**المراجع:** <@${interaction.user.id}>\nالتذكرة دي هتتقفل.`,
                accent: brand.colors.danger,
              })))
              .catch(() => {});
          }
        }
      }
      const dm = card({
        title: status === 'accepted' ? `${brand.emoji.check} تقديمك اتقبل` : `${brand.emoji.cross} تقديمك اترفض`,
        body:
          status === 'accepted'
            ? `مبروك! تقديمك في **${interaction.guild.name}** اتقبل 🎉`
            : `تقديمك في **${interaction.guild.name}** اترفض. تقدر تحاول تاني بعد فترة.`,
        accent: status === 'accepted' ? brand.colors.success : brand.colors.danger,
      });
      const user = await interaction.client.users.fetch(app.user_id).catch(() => null);
      await user?.send(payload(dm)).catch(() => {});

      const updated = { ...app, status };
      return reply(interaction, applicationCard(updated, form), { ephemeral: false });
    }
  },

  async onModal(interaction) {
    const [action, formId] = interaction.customId.split(':').slice(1);
    if (action !== 'submit') return;
    const form = await one('SELECT * FROM application_forms WHERE id = $1', [Number(formId)]);
    if (!form) return fail(interaction, 'النموذج مش موجود', 'جرّب تاني بعدين.');
    const answers = questionsOf(form).map((q, i) => ({ q: q.q, a: interaction.fields.getTextInputValue(`q${i}`) }));
    const app = await one(
      'INSERT INTO applications (guild_id, form_id, user_id, answers) VALUES ($1,$2,$3,$4) RETURNING *',
      [interaction.guildId, form.id, interaction.user.id, JSON.stringify(answers)],
    );
    const reviewChannel = form.review_channel_id
      ? await interaction.guild.channels.fetch(form.review_channel_id).catch(() => null)
      : null;
    if (reviewChannel?.isTextBased()) {
      const message = await reviewChannel.send(payload(applicationCard(app, form)));
      const thread = await message
        .startThread({ name: `تقديم ${interaction.user.username} - #${app.id}` })
        .catch(() => null);
      if (thread) await query('UPDATE applications SET thread_id = $2 WHERE id = $1', [app.id, thread.id]);
    }
    return reply(interaction, card({
      title: `${brand.emoji.check} تقديمك وصل`,
      body: `رقم تقديمك: \`#${app.id}\`\nهنراجعه ونرد عليك في أقرب وقت.`,
      accent: brand.colors.success,
    }));
  },
};
