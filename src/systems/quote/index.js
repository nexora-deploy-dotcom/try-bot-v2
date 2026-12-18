import {
  SlashCommandBuilder,
  ContextMenuCommandBuilder,
  ApplicationCommandType,
  PermissionFlagsBits,
  ChannelType,
  AttachmentBuilder,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { one, query, many } from '../../db/pool.js';
import { quoteCard } from '../../core/cards.js';
import { log } from '../../core/logger.js';

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('quote')
      .setDescription('اقتباسات السيرفر')
      .addSubcommand((s) =>
        s
          .setName('add')
          .setDescription('إضافة اقتباس (رد على رسالة أو اكتب النص)')
          .addStringOption((o) => o.setName('text').setDescription('النص').setMaxLength(900))
          .addUserOption((o) => o.setName('author').setDescription('صاحب الكلام'))
          .addChannelOption((o) => o.setName('channel').setDescription('روم الاقتباسات').addChannelTypes(ChannelType.GuildText)),
      )
      .addSubcommand((s) => s.setName('random').setDescription('اقتباس عشوائي'))
      .addSubcommand((s) =>
        s
          .setName('show')
          .setDescription('اقتباس برقمه')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم الاقتباس').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('delete')
          .setDescription('حذف اقتباس')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم الاقتباس').setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('channel')
          .setDescription('تحديد روم الاقتباسات')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true)),
      ),
    async run(interaction) {
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'add') {
        const referenced = interaction.options.getString('text');
        let text = referenced;
        let author = interaction.options.getUser('author');
        if (!text && interaction.targetMessage) text = interaction.targetMessage.content;
        if (!text && interaction.channel) {
          // no text and no reply: ask for the previous message
          const recent = await interaction.channel.messages.fetch({ limit: 2 }).catch(() => null);
          const prev = recent ? [...recent.values()].find((m) => m.id !== interaction.id && !m.author.bot) : null;
          if (prev) {
            text = prev.content;
            author = prev.author;
          }
        }
        if (!text) return fail(interaction, 'مفيش نص', 'اكتب الاقتباس أو اعمل رد على الرسالة.');
        const cfg = await getSection(guildId, 'quote');
        const targetChannel = interaction.options.getChannel('channel')
          ? interaction.options.getChannel('channel')
          : cfg.channel
            ? interaction.guild.channels.cache.get(cfg.channel)
            : interaction.channel;

        const row_ = await one(
          'INSERT INTO quotes (guild_id, text, author_id, author_name, added_by, channel_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
          [guildId, text.slice(0, 900), author?.id ?? null, author?.username ?? null, interaction.user.id, targetChannel?.id ?? null],
        );
        await interaction.deferReply({ ephemeral: true });
        if (targetChannel?.isTextBased()) {
          await postQuote(targetChannel, row_);
        }
        return reply(interaction, card({
          title: `${brand.emoji.quote} الاقتباس اتسجل`,
          body: `**رقم الاقتباس:** \`#${row_.id}\``,
          accent: brand.colors.success,
        }));
      }

      if (sub === 'random') {
        const row_ = await one('SELECT * FROM quotes WHERE guild_id = $1 ORDER BY random() LIMIT 1', [guildId]);
        if (!row_) return fail(interaction, 'مفيش اقتباسات', 'لسه مفيش اقتباسات في السيرفر.');
        await interaction.deferReply();
        return postQuote(interaction, row_, true);
      }

      if (sub === 'show') {
        const row_ = await one('SELECT * FROM quotes WHERE guild_id = $1 AND id = $2', [guildId, interaction.options.getInteger('id')]);
        if (!row_) return fail(interaction, 'مش لاقيه', 'مفيش اقتباس بالرقم ده.');
        await interaction.deferReply();
        return postQuote(interaction, row_, true);
      }

      if (sub === 'delete') {
        if (!(await requirePerm(interaction, { permissions: [PermissionFlagsBits.ManageMessages] }))) return;
        const row_ = await one('DELETE FROM quotes WHERE guild_id = $1 AND id = $2 RETURNING *', [guildId, interaction.options.getInteger('id')]);
        if (!row_) return fail(interaction, 'مش لاقيه', 'مفيش اقتباس بالرقم ده.');
        return ok(interaction, 'اتمسح', `الاقتباس \`#${row_.id}\` اتشال.`);
      }

      if (sub === 'channel') {
        if (!(await requirePerm(interaction, { adminOnly: true }))) return;
        const channel = interaction.options.getChannel('channel');
        await setSection(guildId, 'quote', { channel: channel.id });
        return ok(interaction, 'تم', `الاقتباسات هتتبعت في ${channel}.`);
      }
    },
  },
];

async function postQuote(target, quote, asReply = false) {
  let buffer = null;
  try {
    buffer = await quoteCard({
      text: quote.text,
      author: quote.author_name ? `@${quote.author_name}` : null,
      source: `اقتباس #${quote.id}`,
      accent: brand.colors.primary,
    });
  } catch (err) {
    log.warn('quote card failed', err.message);
  }
  if (!buffer) {
    return target.reply?.({ content: `> ${quote.text}\n— ${quote.author_name ?? 'مجهول'} (#${quote.id})` });
  }
  const file = new AttachmentBuilder(buffer, { name: `quote-${quote.id}.png` });
  const container = card({
    title: `${brand.emoji.quote} اقتباس #${quote.id}`,
    body: quote.author_name ? `**— ${quote.author_name}**` : null,
    image: `attachment://quote-${quote.id}.png`,
    footer: brand.footer,
  });
  const body = { components: [container], files: [file], flags: 32768 };
  if (asReply && target.reply) return target.reply(body);
  return target.send(body);
}

commands.push({
  data: new ContextMenuCommandBuilder().setName('حفظ كاقتباس').setType(ApplicationCommandType.Message),
  async run(interaction) {
    const message = interaction.targetMessage;
    if (!message?.content) return fail(interaction, 'مفيش نص', 'الرسالة دي ملهاش نص يتسجل.');
    const cfg = await getSection(interaction.guildId, 'quote');
    const row_ = await one(
      'INSERT INTO quotes (guild_id, text, author_id, author_name, added_by, channel_id, message_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [interaction.guildId, message.content.slice(0, 900), message.author.id, message.author.username, interaction.user.id, message.channelId, message.id],
    );
    await interaction.deferReply({ ephemeral: true });
    const target = cfg.channel ? interaction.guild.channels.cache.get(cfg.channel) : interaction.channel;
    if (target?.isTextBased()) await postQuote(target, row_);
    return reply(interaction, card({
      title: `${brand.emoji.quote} اتسجل كاقتباس`,
      body: `**رقم الاقتباس:** \`#${row_.id}\`\n**صاحب الكلام:** ${message.author.username}`,
      accent: brand.colors.success,
    }));
  },
});

export default {
  name: 'quote',
  commands,
};
