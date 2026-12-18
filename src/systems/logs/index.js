import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { brand } from '../../core/brand.js';
import { getSettings, setSection } from '../../db/guild-config.js';
import { log } from '../../core/logger.js';

/** Post an embed to the guild's log channel, if one is configured. */
export async function sendLog(guild, embed) {
  const settings = await getSettings(guild.id);
  const channelId = settings.logs?.channel;
  if (!settings.logs?.enabled || !channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel?.isTextBased()) return;
  await channel.send({ embeds: [embed] }).catch(() => {});
}

const base = (title, color = brand.colors.primary) =>
  new EmbedBuilder().setColor(color).setAuthor({ name: title }).setTimestamp();

function enabled(settings, key) {
  return Boolean(settings.logs?.enabled && settings.logs?.events?.[key]);
}

const INVITE_RE = /(?:https?:\/\/)?(?:www\.)?(?:discord\.(?:gg|io|me|li)|discordapp\.com\/invite|discord\.com\/invite)\/[\w-]+/i;
const URL_RE = /https?:\/\/[^\s<]+/gi;

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

export default {
  name: 'logs',

  async onMessage(message, { client }) {
    const settings = await getSettings(message.guild.id);
    const lp = settings.logs?.linkProtection;
    if (!lp?.enabled) return;
    const member = message.member;
    if (!member) return;
    if (member.permissions.has(PermissionFlagsBits.ManageMessages)) return;
    if ((lp.exemptRoles ?? []).some((id) => member.roles.cache.has(id))) return;

    const invites = message.content.match(INVITE_RE);
    const urls = message.content.match(URL_RE) ?? [];
    let offending = null;
    if (invites && !lp.allowInvites) offending = invites[0];
    if (!offending && urls.length) {
      const whitelist = new Set((lp.whitelist ?? []).map((d) => d.toLowerCase()));
      const bad = urls.find((u) => {
        const d = domainOf(u);
        if (!d) return false;
        return ![...whitelist].some((w) => d === w || d.endsWith(`.${w}`));
      });
      if (bad) offending = bad;
    }
    if (!offending) return;

    await message.delete().catch(() => {});
    try {
      await message.author.send({
        embeds: [
          base('منع الروابط', brand.colors.warning)
            .setDescription(
              `الرابط اللي بعته في **${message.guild.name}** اتشال.\n` +
                `لو محتاج تشارك رابط، كلّم الإدارة.\n\n\`${offending.slice(0, 200)}\``,
            ),
        ],
      });
    } catch {
      /* DMs closed */
    }
    await sendLog(
      message.guild,
      base('رابط اتمنع', brand.colors.warning)
        .setDescription(`**العضو:** ${message.author.tag} (<@${message.author.id}>)\n**الروم:** <#${message.channelId}>`)
        .addFields({ name: 'المحتوى', value: message.content.slice(0, 900) || '—' }),
    );
  },

  async onMessageDelete(message) {
    if (!message.guild || message.author?.bot) return;
    const settings = await getSettings(message.guild.id);
    if (!enabled(settings, 'messageDelete')) return;
    const content = message.content?.slice(0, 1500) || (message.attachments?.size ? '📎 مرفق' : '—');
    await sendLog(
      message.guild,
      base('رسالة اتمسحت', brand.colors.danger)
        .setDescription(`**الروم:** <#${message.channelId}>\n**العضو:** ${message.author?.tag ?? 'غير معروف'} (<@${message.author?.id ?? '0'}>)`)
        .addFields({ name: 'المحتوى', value: content }),
    );
  },

  async onMessageUpdate(oldMessage, newMessage) {
    if (!newMessage.guild || newMessage.author?.bot) return;
    if (oldMessage.content === newMessage.content) return;
    const settings = await getSettings(newMessage.guild.id);
    if (!enabled(settings, 'messageEdit')) return;
    await sendLog(
      newMessage.guild,
      base('رسالة اتعدلت', brand.colors.warning)
        .setDescription(`**الروم:** <#${newMessage.channelId}>\n**العضو:** ${newMessage.author.tag} (<@${newMessage.author.id}>)\n[اذهب للرسالة](${newMessage.url})`)
        .addFields(
          { name: 'قبل', value: (oldMessage.content || '—').slice(0, 800) },
          { name: 'بعد', value: (newMessage.content || '—').slice(0, 800) },
        ),
    );
  },

  async onMemberAdd(member) {
    const settings = await getSettings(member.guild.id);
    if (!enabled(settings, 'memberJoin')) return;
    const created = Math.floor(member.user.createdTimestamp / 1000);
    await sendLog(
      member.guild,
      base('عضو جديد', brand.colors.success)
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
        .setDescription(`<@${member.id}> انضم للسيرفر\n**الحساب اتعمل:** <t:${created}:R>\n**الأعضاء:** ${member.guild.memberCount}`),
    );
  },

  async onMemberRemove(member) {
    const settings = await getSettings(member.guild.id);
    if (!enabled(settings, 'memberLeave')) return;
    const roles = member.roles?.cache?.filter((r) => r.id !== member.guild.id).map((r) => r.name).join(', ') || '—';
    await sendLog(
      member.guild,
      base('عضو خرج', brand.colors.danger)
        .setDescription(`**${member.user.tag}** (<@${member.id}>) خرج من السيرفر\n**الرتب:** ${roles.slice(0, 500)}`),
    );
  },

  async onMemberUpdate(oldMember, newMember) {
    if (!newMember.guild) return;
    const settings = await getSettings(newMember.guild.id);
    if (!enabled(settings, 'memberUpdate')) return;
    const added = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
    const removed = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
    if (added.size) {
      await sendLog(newMember.guild, base('رتبة اتضافت', brand.colors.success).setDescription(
        `**العضو:** <@${newMember.id}>\n**الرتب:** ${added.map((r) => r.name).join(', ')}`,
      ));
    }
    if (removed.size) {
      await sendLog(newMember.guild, base('رتبة اتشالت', brand.colors.warning).setDescription(
        `**العضو:** <@${newMember.id}>\n**الرتب:** ${removed.map((r) => r.name).join(', ')}`,
      ));
    }
    if (oldMember.nickname !== newMember.nickname) {
      await sendLog(newMember.guild, base('اسم اتغير', brand.colors.soft).setDescription(
        `**العضو:** <@${newMember.id}>\n**قبل:** ${oldMember.nickname ?? '—'}\n**بعد:** ${newMember.nickname ?? '—'}`,
      ));
    }
  },

  async onVoiceState(oldState, newState) {
    const guild = newState.guild ?? oldState.guild;
    if (!guild) return;
    const settings = await getSettings(guild.id);
    if (!enabled(settings, 'voice')) return;
    const member = newState.member ?? oldState.member;
    if (!member || member.user.bot) return;
    if (!oldState.channelId && newState.channelId) {
      await sendLog(guild, base('دخل روم صوتي', brand.colors.success).setDescription(`<@${member.id}> دخل <#${newState.channelId}>`));
    } else if (oldState.channelId && !newState.channelId) {
      await sendLog(guild, base('خرج من روم صوتي', brand.colors.muted).setDescription(`<@${member.id}> خرج من <#${oldState.channelId}>`));
    } else if (oldState.channelId !== newState.channelId) {
      await sendLog(guild, base('غيّر الروم الصوتي', brand.colors.soft).setDescription(`<@${member.id}> انتقل من <#${oldState.channelId}> لـ <#${newState.channelId}>`));
    }
  },

  async onChannelChange(oldChannel, newChannel) {
    const guild = newChannel?.guild ?? oldChannel?.guild;
    if (!guild) return;
    const settings = await getSettings(guild.id);
    if (!enabled(settings, 'channelUpdate')) return;
    if (!oldChannel) {
      await sendLog(guild, base('روم جديد', brand.colors.success).setDescription(`<#${newChannel.id}> (${newChannel.type})`));
      return;
    }
    if (!newChannel) {
      await sendLog(guild, base('روم اتمسح', brand.colors.danger).setDescription(`**#${oldChannel.name}**`));
      return;
    }
    if (oldChannel.name !== newChannel.name) {
      await sendLog(guild, base('اسم روم اتغير', brand.colors.soft).setDescription(`**قبل:** #${oldChannel.name}\n**بعد:** <#${newChannel.id}>`));
    }
  },

  async onRoleChange(oldRole, newRole) {
    const guild = newRole?.guild ?? oldRole?.guild;
    if (!guild) return;
    const settings = await getSettings(guild.id);
    if (!enabled(settings, 'roleUpdate')) return;
    if (!oldRole) return sendLog(guild, base('رتبة جديدة', brand.colors.success).setDescription(`**${newRole.name}**`));
    if (!newRole) return sendLog(guild, base('رتبة اتمسحت', brand.colors.danger).setDescription(`**${oldRole.name}**`));
    if (oldRole.name !== newRole.name || oldRole.color !== newRole.color) {
      return sendLog(guild, base('رتبة اتعدلت', brand.colors.soft).setDescription(`**قبل:** ${oldRole.name}\n**بعد:** ${newRole.name}`));
    }
  },

  async onBan(guild, user, type) {
    const settings = await getSettings(guild.id);
    if (!enabled(settings, 'ban')) return;
    await sendLog(
      guild,
      base(type === 'add' ? 'حظر' : 'رفع حظر', type === 'add' ? brand.colors.danger : brand.colors.success)
        .setDescription(`**${user.tag}** (<@${user.id}>)`),
    );
  },

  async onReady() {
    log.debug('logs system ready');
  },
};
