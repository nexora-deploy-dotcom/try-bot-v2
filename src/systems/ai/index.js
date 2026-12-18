import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { one, query } from '../../db/pool.js';
import { config } from '../../config.js';
import { log } from '../../core/logger.js';

const history = new Map(); // channelId -> [{role, content}]
const MAX_HISTORY = 12;

const DEFAULT_SYSTEM = `انت مساعد داخل سيرفر ديسكورد عربي اسمه "TRY Community".
اتكلم بالمصري البسيط، خليك مختصر ومفيد، ومتطولش.
متفتيش فتاوى ولا آراء دينية من عندك: لو السؤال ديني قوله ياخد رأي شيخ موثوق أو يستخدم أوامر /quran و /hadith.
لو مش عارف حاجة قول مش عارف.`;

function pushHistory(channelId, role, content) {
  const list = history.get(channelId) ?? [];
  list.push({ role, content: content.slice(0, 2000) });
  while (list.length > MAX_HISTORY) list.shift();
  history.set(channelId, list);
}

async function askGroq(messages) {
  const res = await fetch(config.ai.baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.ai.apiKey}`,
    },
    body: JSON.stringify({
      model: config.ai.model,
      messages,
      temperature: 0.6,
      max_tokens: 700,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`groq ${res.status}: ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  return json.choices?.[0]?.message?.content?.trim() ?? '';
}

async function quotaLeft(guildId, userId, limit) {
  const row = await one(
    `INSERT INTO ai_usage (guild_id, user_id, day, count) VALUES ($1,$2,CURRENT_DATE,0)
     ON CONFLICT (guild_id, user_id, day) DO UPDATE SET count = ai_usage.count
     RETURNING count`,
    [guildId, userId],
  );
  return Math.max(0, limit - row.count);
}

async function bumpUsage(guildId, userId) {
  await query(
    `INSERT INTO ai_usage (guild_id, user_id, day, count) VALUES ($1,$2,CURRENT_DATE,1)
     ON CONFLICT (guild_id, user_id, day) DO UPDATE SET count = ai_usage.count + 1`,
    [guildId, userId],
  );
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('ai')
      .setDescription('إعدادات الشات الذكي')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('channel')
          .setDescription('إضافة أو إزالة روم للشات الذكي')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('persona')
          .setDescription('تغيير شخصية البوت')
          .addStringOption((o) => o.setName('text').setDescription('التعليمات').setRequired(true).setMaxLength(1000)),
      )
      .addSubcommand((s) => s.setName('toggle').setDescription('تشغيل/إيقاف الشات الذكي'))
      .addSubcommand((s) => s.setName('status').setDescription('حالة الشات الذكي')),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const cfg = await getSection(interaction.guildId, 'ai');
      if (sub === 'channel') {
        const channel = interaction.options.getChannel('channel');
        const channels = new Set(cfg.channels ?? []);
        if (channels.has(channel.id)) channels.delete(channel.id);
        else channels.add(channel.id);
        await setSection(interaction.guildId, 'ai', { channels: [...channels] });
        return ok(interaction, 'تم', channels.has(channel.id) ? `${channel} اتضاف للشات الذكي.` : `${channel} اتشال.`);
      }
      if (sub === 'persona') {
        await setSection(interaction.guildId, 'ai', { persona: interaction.options.getString('text') });
        return ok(interaction, 'تم', 'الشخصية اتحدثت.');
      }
      if (sub === 'toggle') {
        await setSection(interaction.guildId, 'ai', { enabled: !cfg.enabled });
        return ok(interaction, 'تم', !cfg.enabled ? 'الشات الذكي اتشغّل.' : 'الشات الذكي اتوقف.');
      }
      return reply(interaction, card({
        title: 'حالة الشات الذكي',
        body: [
          `**الحالة:** ${cfg.enabled ? 'شغّال 🟢' : 'متوقف 🔴'}`,
          `**الأروام:** ${(cfg.channels ?? []).map((id) => `<#${id}>`).join(', ') || 'مفيش'}`,
          `**المزوّد:** Groq (${config.ai.model})`,
          `**الحد اليومي:** ${cfg.dailyLimit ?? config.ai.dailyLimit} رسالة لكل عضو`,
        ].join('\n'),
      }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('ask')
      .setDescription('اسأل الذكاء الاصطناعي أي حاجة')
      .addStringOption((o) => o.setName('question').setDescription('سؤالك').setRequired(true).setMaxLength(1000)),
    async run(interaction) {
      const settings = await getSection(interaction.guildId, 'ai');
      if (!settings.enabled) return fail(interaction, 'الشات الذكي مقفول', 'الإدارة قافلة الميزة دي.');
      if (!config.ai.apiKey) return fail(interaction, 'مفيش مفتاح', 'المزوّد مش متظبط على السيرفر.');
      const limit = settings.dailyLimit ?? config.ai.dailyLimit;
      const left = await quotaLeft(interaction.guildId, interaction.user.id, limit);
      if (left <= 0) return fail(interaction, 'خلص حدك اليومي', `الحد ${limit} رسالة في اليوم. جرّب بكرة.`);

      await interaction.deferReply();
      const question = interaction.options.getString('question');
      try {
        const answer = await askGroq([
          { role: 'system', content: settings.persona || DEFAULT_SYSTEM },
          { role: 'user', content: question },
        ]);
        await bumpUsage(interaction.guildId, interaction.user.id);
        return interaction.editReply({
          components: [card({
            title: `${brand.emoji.ai} إجابة`,
            body: answer.slice(0, 3800) || 'مفيش رد.',
            fields: [`**سؤالك:** ${question.slice(0, 300)}`],
            footer: `فاضل لك ${left - 1} رسالة اليوم - ${brand.footer}`,
          })],
          flags: 32768,
        });
      } catch (err) {
        log.error('groq ask failed', err.message);
        return interaction.editReply({ content: 'الذكاء الاصطناعي مش متاح دلوقتي، جرّب بعد شوية.' });
      }
    },
  },
];

export default {
  name: 'ai',
  commands,

  async onMessage(message, { client }) {
    if (!config.ai.apiKey) return;
    const settings = await getSection(message.guild.id, 'ai');
    if (!settings.enabled) return;
    const mentioned = message.mentions.has(client.user.id);
    const inChannel = (settings.channels ?? []).includes(message.channelId);
    if (!mentioned && !inChannel) return;

    const content = message.content.replace(new RegExp(`<@!?${client.user.id}>`, 'g'), '').trim();
    if (!content) return;

    const limit = settings.dailyLimit ?? config.ai.dailyLimit;
    const left = await quotaLeft(message.guild.id, message.author.id, limit);
    if (left <= 0) {
      await message.react('⏳').catch(() => {});
      return;
    }

    const historyKey = message.channelId;
    const messages = [
      { role: 'system', content: settings.persona || DEFAULT_SYSTEM },
      ...(history.get(historyKey) ?? []),
      { role: 'user', content: `${message.author.username}: ${content}`.slice(0, 2000) },
    ];

    await message.channel.sendTyping().catch(() => {});
    try {
      const answer = await askGroq(messages);
      if (!answer) return;
      pushHistory(historyKey, 'user', `${message.author.username}: ${content}`);
      pushHistory(historyKey, 'assistant', answer);
      await bumpUsage(message.guild.id, message.author.id);
      await message.reply({
        components: [card({
          title: `${brand.emoji.ai} ${brand.name}`,
          body: answer.slice(0, 3800),
          footer: `فاضل لك ${left - 1} رسالة اليوم`,
        })],
        flags: 32768,
        allowedMentions: { repliedUser: false },
      });
    } catch (err) {
      log.error('groq reply failed', err.message);
      await message.reply('مش قادر أرد دلوقتي، جرّب تاني بعد شوية.').catch(() => {});
    }
  },
};
