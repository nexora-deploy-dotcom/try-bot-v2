import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import Parser from 'rss-parser';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply, payload } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection } from '../../db/guild-config.js';
import { one, query, many } from '../../db/pool.js';
import { log } from '../../core/logger.js';

const parser = new Parser({ timeout: 15000, headers: { 'User-Agent': 'TRY-BOT/2.0' } });

/** Suggested free Arabic feeds the owner can enable with one command. */
export const SUGGESTED_FEEDS = [
  { name: 'الجزيرة - عاجل', url: 'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9' },
  { name: 'BBC عربي', url: 'https://feeds.bbci.co.uk/arabic/rss.xml' },
  { name: 'سكاي نيوز عربية', url: 'https://www.skynewsarabia.com/web/rss/95.xml' },
  { name: 'RT عربي', url: 'https://arabic.rt.com/rss/' },
];

async function fetchFeed(url) {
  const feed = await parser.parseURL(url);
  return (feed.items ?? []).slice(0, 12).map((item) => ({
    title: item.title ?? 'بدون عنوان',
    link: item.link ?? '',
    guid: item.guid ?? item.link ?? item.title,
    isoDate: item.isoDate ? new Date(item.isoDate) : new Date(),
    snippet: (item.contentSnippet ?? item.content ?? '').replace(/\s+/g, ' ').slice(0, 400),
    source: feed.title ?? url,
  }));
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('news')
      .setDescription('الأخبار التلقائية')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('add')
          .setDescription('إضافة مصدر أخبار')
          .addStringOption((o) => o.setName('url').setDescription('رابط RSS').setRequired(true))
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true))
          .addStringOption((o) => o.setName('name').setDescription('اسم المصدر')),
      )
      .addSubcommand((s) => s.setName('suggested').setDescription('مصادر جاهزة (عربي)'))
      .addSubcommand((s) =>
        s
          .setName('remove')
          .setDescription('حذف مصدر')
          .addIntegerOption((o) => o.setName('id').setDescription('رقم المصدر').setRequired(true)),
      )
      .addSubcommand((s) => s.setName('list').setDescription('المصادر المضافة'))
      .addSubcommand((s) =>
        s
          .setName('test')
          .setDescription('تجربة مصدر قبل الإضافة')
          .addStringOption((o) => o.setName('url').setDescription('رابط RSS').setRequired(true)),
      ),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;

      if (sub === 'suggested') {
        return reply(interaction, card({
          title: `${brand.emoji.news} مصادر جاهزة`,
          body: SUGGESTED_FEEDS.map((f) => `**${f.name}**\n\`${f.url}\``).join('\n\n'),
          fields: ['ضيفهم بـ `/news add url:<الرابط> channel:<الروم>`'],
        }));
      }

      if (sub === 'add') {
        const url = interaction.options.getString('url');
        const channel = interaction.options.getChannel('channel');
        const name = interaction.options.getString('name') ?? url;
        try {
          await fetchFeed(url);
        } catch (err) {
          return fail(interaction, 'الرابط مش شغال', `مش قادر أقرا الـ RSS: ${err.message.slice(0, 120)}`);
        }
        const row_ = await one(
          `INSERT INTO news_feeds (guild_id, url, channel_id, name) VALUES ($1,$2,$3,$4)
           ON CONFLICT (guild_id, url) DO UPDATE SET channel_id = EXCLUDED.channel_id, active = true
           RETURNING *`,
          [guildId, url, channel.id, name],
        );
        return ok(interaction, 'تم', `**${name}** هينزل في ${channel}.\n**رقم المصدر:** ${row_.id}`);
      }

      if (sub === 'remove') {
        const row_ = await one('DELETE FROM news_feeds WHERE guild_id = $1 AND id = $2 RETURNING *', [
          guildId, interaction.options.getInteger('id'),
        ]);
        if (!row_) return fail(interaction, 'مش لاقيه', 'مفيش مصدر بالرقم ده.');
        return ok(interaction, 'اتشال', `المصدر **${row_.name}** اتوقف.`);
      }

      if (sub === 'list') {
        const rows = await many('SELECT * FROM news_feeds WHERE guild_id = $1 ORDER BY id', [guildId]);
        return reply(interaction, card({
          title: 'مصادر الأخبار',
          body: rows.length
            ? rows.map((r) => `\`#${r.id}\` **${r.name}** - <#${r.channel_id}> - ${r.active ? '🟢' : '🔴'}`).join('\n')
            : 'مفيش مصادر مضافة.',
        }));
      }

      if (sub === 'test') {
        const url = interaction.options.getString('url');
        await interaction.deferReply({ ephemeral: true });
        try {
          const items = await fetchFeed(url);
          return reply(interaction, card({
            title: 'المصدر شغال',
            body: items.slice(0, 5).map((i) => `• [${i.title}](${i.link})`).join('\n'),
            footer: `${items.length} عنصر`,
            accent: brand.colors.success,
          }));
        } catch (err) {
          return fail(interaction, 'مش شغال', err.message.slice(0, 200));
        }
      }
    },
  },
];

async function postNewItems(client, feed) {
  const channel = await client.channels.fetch(feed.channel_id).catch(() => null);
  if (!channel?.isTextBased()) return 0;
  let items;
  try {
    items = await fetchFeed(feed.url);
  } catch (err) {
    log.warn(`news feed ${feed.url} failed: ${err.message}`);
    return 0;
  }
  let posted = 0;
  for (const item of items.slice(0, 3).reverse()) {
    const seen = await one('SELECT 1 FROM news_items WHERE guild_id = $1 AND guid = $2', [feed.guild_id, item.guid]);
    if (seen) continue;
    await channel.send(payload(card({
      title: `${brand.emoji.news} ${item.title.slice(0, 250)}`,
      body: item.snippet ? item.snippet.slice(0, 1200) : 'اضغط على الرابط لقراءة الخبر.',
      fields: [item.link ? `[اقرأ الخبر](${item.link})` : null].filter(Boolean),
      footer: `${feed.name ?? item.source} - ${brand.footer}`,
    }))).catch(() => {});
    await query('INSERT INTO news_items (guild_id, guid, feed_url) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [
      feed.guild_id, item.guid, feed.url,
    ]);
    posted++;
  }
  await query('UPDATE news_feeds SET last_seen = now() WHERE id = $1', [feed.id]);
  return posted;
}

export default {
  name: 'news',
  commands,
};

/** Scheduler hook: pull every active feed. */
export async function tickNews(client) {
  const rows = await many('SELECT * FROM news_feeds WHERE active = true');
  for (const feed of rows) {
    const guild = client.guilds.cache.get(feed.guild_id);
    if (!guild) continue;
    const settings = await getSection(guild.id, 'news');
    if (!settings.enabled) continue;
    const n = await postNewItems(client, feed);
    if (n) log.info(`news: posted ${n} item(s) from ${feed.name ?? feed.url}`);
  }
}
