import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  AttachmentBuilder,
  MediaGalleryBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply, payload } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { memberCard } from '../../core/cards.js';
import { welcomeCard } from '../../core/welcome-card.js';
import { log } from '../../core/logger.js';

function fill(template, member, settings = {}) {
  const channelRef = (id, fallback) => (id ? `<#${id}>` : fallback);
  return String(template ?? '')
    .replaceAll('{member}', `<@${member.id}>`)
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{user.name}', member.user.username)
    .replaceAll('{user.tag}', member.user.tag)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{count}', String(member.guild.memberCount))
    .replaceAll('{rules}', channelRef(settings.rulesChannel, 'روم القوانين'))
    .replaceAll('{support}', channelRef(settings.supportChannel, 'روم التذاكر'))
    .replaceAll('{created}', `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`);
}

async function sendCardMessage(channel, { member, text, subtitle, kind }) {
  let buffer = null;
  // Join card uses the designed template: avatar composited into its circle,
  // name and member number drawn into its slots.
  if (kind === 'welcome') {
    try {
      buffer = await welcomeCard({
        avatarUrl: member.user.displayAvatarURL({ extension: 'png', size: 512 }),
        name: member.displayName || member.user.globalName || member.user.username,
        tag: member.user.username,
        memberCount: member.guild.memberCount,
        guild: member.guild,
      });
    } catch (err) {
      log.warn('welcome template card failed, falling back', err.message);
    }
  }
  if (!buffer) {
    try {
      buffer = await memberCard({
        avatarUrl: member.user.displayAvatarURL({ extension: 'png', size: 512 }),
        name: member.user.globalName || member.user.username,
        subtitle,
        serverName: member.guild.name,
        memberCount: member.guild.memberCount,
        kind,
        accent: kind === 'leave' ? '#6b7a90' : brand.colors.primary,
      });
    } catch (err) {
      log.warn('card render failed', err.message);
    }
  }
  if (!buffer) return channel.send({ content: text }).catch(() => null);

  const file = new AttachmentBuilder(buffer, { name: `${kind}.png` });
  const container = new ContainerBuilder()
    .setAccentColor(kind === 'leave' ? brand.colors.muted : brand.colors.primary)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems({ media: { url: `attachment://${kind}.png` } }),
    )
    .addTextDisplayComponents(new TextDisplayBuilder({ content: text }));
  return channel.send({ components: [container], files: [file], flags: payload().flags }).catch((err) => {
    log.warn('welcome send failed', err.message);
    return null;
  });
}

const FARYAL_GUILD = /faryal|فاريال/i;
const FARYAL_WELCOME_TEXT =
  'أهلاً بيك في Faryal ⚔️🔥\n' +
  'نوّرت السيرفر! ابدأ من #القوانين عشان تعرف النظام، وبعدها عرّفنا بنفسك في #عرّف・نفسك، ' +
  'ولو محتاج أي حاجة افتح تكت من #التكت.\n' +
  'استمتع وخلّي شغلك محترم 🤝';
const faryalSetupTried = new Set();

// Zero-config start for the Faryal server: the first member to join finds the
// welcome room, turns the system on with the approved text and the designed card.
async function setupFaryalWelcome(guild) {
  if (faryalSetupTried.has(guild.id)) return getSection(guild.id, 'welcome');
  faryalSetupTried.add(guild.id);
  const channel = guild.channels.cache.find(
    (c) => c.isTextBased() && !c.isThread() && /ترحيب|welcome/i.test(c.name ?? ''),
  );
  const patch = { enabled: true, card: true, message: FARYAL_WELCOME_TEXT };
  if (channel) patch.channel = channel.id;
  const next = await setSection(guild.id, 'welcome', patch);
  const me = guild.members.me;
  const perms = channel && me ? channel.permissionsFor(me) : null;
  const canPost = Boolean(perms && perms.has(['ViewChannel', 'SendMessages', 'AttachFiles']));
  log.info(
    `Faryal welcome set up for ${guild.name} (${guild.id}): channel=${channel ? channel.name : 'none found'} ` +
      `id=${channel ? channel.id : '-'} canPost=${canPost}`,
  );
  return next;
}

// One-shot proof that the card actually posts on the designed server. Enabled only
// with WELCOME_TEST=1, posts a placeholder member, then removes its own message.
async function postTestWelcome(guild) {
  try {
    const settings = await getSection(guild.id, 'welcome');
    const channel = guild.channels.cache.get(settings.channel ?? '');
    if (!channel?.isTextBased()) {
      log.warn('test welcome: welcome channel not found');
      return;
    }
    const png = await welcomeCard({
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
      name: 'Test Member',
      tag: 'test',
      memberCount: guild.memberCount,
      guild,
    });
    const file = new AttachmentBuilder(png, { name: 'welcome.png' });
    const container = new ContainerBuilder()
      .setAccentColor(brand.colors.primary)
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems({ media: { url: 'attachment://welcome.png' } }),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder({ content: '-# test render - this message removes itself' }),
      );
    const msg = await channel.send({ components: [container], files: [file], flags: payload().flags });
    log.info(`test welcome posted in #${channel.name} id=${msg.id}`);
    setTimeout(() => {
      msg.delete().then(() => log.info(`test welcome deleted id=${msg.id}`)).catch((err) => log.warn(`test welcome delete failed: ${err.message}`));
    }, 60000);
  } catch (err) {
    log.warn(`test welcome failed: ${err.message}`);
  }
}

// One-shot: remove welcome posts from the designed server's welcome room.
// Only greetings go: this bot's own messages, and bot messages that read as a
// welcome. Everything else in the channel is left alone. WELCOME_CLEAN=1.
const WELCOME_TEXT_RE = /(أهلاً|أهلا|مرحبا|مرحبًا|نوّرت|نورت|welcome|ترحيب)/i;

async function cleanupWelcomeMessages(guild, client) {
  try {
    const settings = await getSection(guild.id, 'welcome');
    const channel = guild.channels.cache.get(settings.channel ?? '');
    if (!channel?.isTextBased()) {
      log.warn('cleanup: welcome channel not found');
      return;
    }
    let scanned = 0;
    let deleted = 0;
    const failed = [];
    let before;
    for (let page = 0; page < 3; page += 1) {
      const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
      if (!batch.size) break;
      scanned += batch.size;
      before = batch.last().id;
      for (const m of batch.values()) {
        const ours = m.author?.id === client.user.id;
        const looksWelcome = WELCOME_TEXT_RE.test(m.content ?? '') || m.attachments?.size > 0 || (m.components?.length ?? 0) > 0;
        const candidate = ours || (m.author?.bot && looksWelcome);
        if (!candidate) continue;
        try {
          await m.delete();
          deleted += 1;
          log.info(`cleanup: deleted ${m.id} author=${m.author?.tag ?? m.author?.id} bot=${Boolean(m.author?.bot)}`);
        } catch (err) {
          failed.push(m.id);
          log.warn(`cleanup: could not delete ${m.id} (${err.message})`);
        }
      }
      if (batch.size < 100) break;
    }
    log.info(`cleanup done: scanned=${scanned} deleted=${deleted} failed=${failed.length}`);
  } catch (err) {
    log.warn(`cleanup failed: ${err.message}`);
  }
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('welcome')
      .setDescription('إعداد رسالة الترحيب')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('channel')
          .setDescription('تحديد روم الترحيب')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true)),
      )
      .addSubcommand((s) =>
        s
          .setName('message')
          .setDescription('تغيير نص الترحيب ({user} {server} {count})')
          .addStringOption((o) => o.setName('text').setDescription('النص').setRequired(true).setMaxLength(1500)),
      )
      .addSubcommand((s) => s.setName('card').setDescription('تشغيل/إيقاف كارت الترحيب'))
      .addSubcommand((s) => s.setName('dm').setDescription('تشغيل/إيقاف رسالة ترحيب في الخاص'))
      .addSubcommand((s) => s.setName('toggle').setDescription('تشغيل/إيقاف نظام الترحيب'))
      .addSubcommand((s) =>
        s
          .setName('goodbye')
          .setDescription('إعداد رسالة الوداع')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText))
          .addStringOption((o) => o.setName('text').setDescription('النص ({user} {server} {count})').setMaxLength(1500)),
      )
      .addSubcommand((s) => s.setName('preview').setDescription('معاينة كارت الترحيب')),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const guildId = interaction.guildId;
      const current = await getSection(guildId, 'welcome');

      if (sub === 'channel') {
        const channel = interaction.options.getChannel('channel');
        await setSection(guildId, 'welcome', { channel: channel.id, enabled: true });
        return ok(interaction, 'تم', `رسايل الترحيب هتتبعت في ${channel}.`);
      }
      if (sub === 'message') {
        const text = interaction.options.getString('text');
        await setSection(guildId, 'welcome', { message: text });
        return ok(interaction, 'تم', `نص الترحيب بقى:\n>>> ${text}`);
      }
      if (sub === 'card') {
        const next = !current.card;
        await setSection(guildId, 'welcome', { card: next });
        return ok(interaction, 'تم', next ? 'كارت الترحيب اتشغّل.' : 'كارت الترحيب اتقفل (نص بس).');
      }
      if (sub === 'dm') {
        const next = !current.dm;
        await setSection(guildId, 'welcome', { dm: next });
        return ok(interaction, 'تم', next ? 'هبعت رسالة ترحيب في الخاص كمان.' : 'رسالة الخاص اتقفلت.');
      }
      if (sub === 'toggle') {
        const next = !current.enabled;
        await setSection(guildId, 'welcome', { enabled: next });
        return ok(interaction, 'تم', next ? 'نظام الترحيب اتشغّل.' : 'نظام الترحيب اتوقف.');
      }
      if (sub === 'goodbye') {
        const channel = interaction.options.getChannel('channel');
        const text = interaction.options.getString('text');
        const patch = { leave: {} };
        if (channel) patch.leave.channel = channel.id;
        if (text) patch.leave.message = text;
        await setSection(guildId, 'welcome', patch);
        return ok(interaction, 'تم', 'إعدادات الوداع اتحدثت.');
      }
      if (sub === 'preview') {
        await interaction.deferReply({ ephemeral: true });
        return sendCardMessage(interaction.channel, {
          member: interaction.member,
          text: fill(current.message, interaction.member),
          subtitle: 'كده شكل الترحيب',
          kind: 'welcome',
        });
      }
    },
  },
];

export default {
  name: 'welcome',
  commands,

  async onReady({ client }) {
    // Report the welcome room state for the designed server on every boot, so a
    // missing permission shows up in the logs without waiting for a join.
    for (const guild of client.guilds.cache.values()) {
      if (!FARYAL_GUILD.test(guild.name ?? '')) continue;
      try {
        const settings = await getSection(guild.id, 'welcome');
        const channel = guild.channels.cache.get(settings.channel ?? '');
        const me = guild.members.me;
        const perms = channel && me ? channel.permissionsFor(me) : null;
        const NEEDED = ['ViewChannel', 'SendMessages', 'AttachFiles'];
        const missing = NEEDED.filter((p) => !perms || !perms.has(p));
        log.info(
          `Faryal check: guild=${guild.name} (${guild.id}) channel=${channel ? channel.name : 'missing'} ` +
            `id=${channel ? channel.id : '-'} canPost=${missing.length === 0} ` +
            `missing=${missing.length ? missing.join(',') : 'none'} botRole=${me ? (me.roles?.botRole?.name ?? me.roles?.highest?.name ?? 'unknown') : 'no-member'}`,
        );
        // This server is welcome-only: switch off the systems that run by default
        // (XP tracking) so nothing else acts there.
        const levels = await getSection(guild.id, 'levels');
        if (levels.enabled) {
          await setSection(guild.id, 'levels', { enabled: false });
          log.info(`Faryal: levels turned off (welcome only)`);
        }
        if (process.env.WELCOME_TEST === '1') {
          await postTestWelcome(guild);
        }
        if (process.env.WELCOME_CLEAN === '1') {
          await cleanupWelcomeMessages(guild, client);
        }
        const logsCfg = await getSection(guild.id, 'logs');
        if (logsCfg.enabled && !logsCfg.channel) {
          await setSection(guild.id, 'logs', { enabled: false });
          log.info(`Faryal: logging turned off (welcome only)`);
        }
      } catch (err) {
        log.warn(`Faryal check failed: ${err.message}`);
      }
    }
  },

  async onGuildCreate(guild) {
    if (!FARYAL_GUILD.test(guild.name ?? '')) return;
    await setupFaryalWelcome(guild);
  },

  async onMemberAdd(member) {
    let settings = await getSection(member.guild.id, 'welcome');
    if (!settings.channel && FARYAL_GUILD.test(member.guild.name ?? '')) {
      settings = await setupFaryalWelcome(member.guild);
    }
    if (!settings.enabled) return;
    const channelId = settings.channel;
    if (channelId) {
      const channel = member.guild.channels.cache.get(channelId);
      if (channel?.isTextBased()) {
        const text = fill(settings.message, member, settings);
        if (settings.card) {
          await sendCardMessage(channel, { member, text, subtitle: 'أهلاً بيك معانا', kind: 'welcome' });
        } else {
          await channel.send({ content: text }).catch(() => {});
        }
      }
    }
    if (settings.dm) {
      await member
        .send(payload(card({
          title: `أهلاً بيك في ${member.guild.name}`,
          body: fill(settings.message, member, settings),
          accent: brand.colors.primary,
          footer: brand.footer,
        })))
        .catch(() => {});
    }
  },

  async onMemberRemove(member) {
    const settings = await getSection(member.guild.id, 'welcome');
    const leave = settings.leave ?? {};
    if (!leave.enabled) return;
    const channelId = leave.channel || settings.channel;
    if (!channelId) return;
    const channel = member.guild.channels.cache.get(channelId);
    if (!channel?.isTextBased()) return;
    const text = fill(leave.message, member, settings);
    if (leave.card) {
      await sendCardMessage(channel, { member, text, subtitle: 'ساب السيرفر', kind: 'leave' });
    } else {
      await channel.send({ content: text }).catch(() => {});
    }
  },
};
