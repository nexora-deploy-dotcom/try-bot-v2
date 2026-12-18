/**
 * Components v2 UI kit. Every user-facing panel in TRY BOT is built here so the
 * whole bot keeps one look: blue container, bold title, thin divider, quiet footer.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  SeparatorSpacingSize,
} from 'discord.js';
import { brand } from './brand.js';

export const V2 = MessageFlags.IsComponentsV2;

export const text = (content) => new TextDisplayBuilder({ content });
export const divider = (spacing = SeparatorSpacingSize.Small) => new SeparatorBuilder({ spacing, divider: true });

export function button(id, label, style = ButtonStyle.Secondary, extra = {}) {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  if (extra.emoji) b.setEmoji(extra.emoji);
  if (extra.disabled) b.setDisabled(true);
  if (extra.url) return new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(extra.url);
  return b;
}

export function row(...buttons) {
  return new ActionRowBuilder().addComponents(...buttons);
}

export function select(id, placeholder, options, { min = 1, max = 1 } = {}) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).setMinValues(min).setMaxValues(max).addOptions(options),
  );
}

/**
 * Build a card container.
 * @param {object} o
 * @param {string} [o.title] headline in bold
 * @param {string} [o.body] main markdown body
 * @param {string[]} [o.fields] extra lines shown under a divider
 * @param {string} [o.footer] small quiet line
 * @param {string} [o.image] image url shown in a media gallery
 * @param {string} [o.thumb] small thumbnail next to the title
 * @param {import('discord.js').ActionRowBuilder[]} [o.rows]
 * @param {boolean} [o.rowsFirst] put the action rows above the text (control bar look)
 * @param {number} [o.accent]
 */
export function card({
  title,
  body,
  fields = [],
  footer,
  image,
  thumb,
  rows = [],
  rowsFirst = false,
  accent = brand.colors.primary,
} = {}) {
  const container = new ContainerBuilder().setAccentColor(accent);
  if (rowsFirst && rows.length) container.addActionRowComponents(...rows);
  const head = [title ? `### ${title}` : null, body].filter(Boolean).join('\n');
  if (head) {
    if (thumb) {
      const section = new SectionBuilder().addTextDisplayComponents(text(head));
      section.setThumbnailAccessory(new ThumbnailBuilder({ media: { url: thumb } }));
      container.addSectionComponents(section);
    } else {
      container.addTextDisplayComponents(text(head));
    }
  }
  if (fields.length) {
    container.addSeparatorComponents(divider());
    container.addTextDisplayComponents(text(fields.join('\n')));
  }
  if (image) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: image } }));
  }
  if (!rowsFirst && rows.length) container.addActionRowComponents(...rows);
  if (footer) {
    container.addSeparatorComponents(divider('small'));
    container.addTextDisplayComponents(text(`-# ${footer}`));
  }
  return container;
}

/** Wrap containers into a payload the API accepts. */
export function payload(...components) {
  return { components, flags: V2 };
}

export function ephemeralPayload(...components) {
  return { components, flags: V2 | MessageFlags.Ephemeral };
}

export async function reply(interaction, container, { ephemeral = true } = {}) {
  const data = ephemeral ? ephemeralPayload(container) : payload(container);
  if (interaction.deferred || interaction.replied) return interaction.editReply(data);
  return interaction.reply(data);
}

export async function followUp(interaction, container, { ephemeral = true } = {}) {
  const data = ephemeral ? ephemeralPayload(container) : payload(container);
  if (!interaction.replied && !interaction.deferred) return interaction.reply(data);
  return interaction.followUp(data);
}

export const ok = (interaction, title, body, extra = {}) =>
  reply(interaction, card({ title: `${brand.emoji.check} ${title}`, body, accent: brand.colors.success, ...extra }));

export const fail = (interaction, title, body, extra = {}) =>
  reply(interaction, card({ title: `${brand.emoji.cross} ${title}`, body, accent: brand.colors.danger, ...extra }));

export const warn = (interaction, title, body, extra = {}) =>
  reply(interaction, card({ title: `${brand.emoji.warn} ${title}`, body, accent: brand.colors.warning, ...extra }));

export const info = (interaction, title, body, extra = {}) =>
  reply(interaction, card({ title, body, ...extra }));

/** Send a card to a channel by id, ignoring failures (logging must never crash a feature). */
export async function sendCard(channel, container) {
  if (!channel || !channel.isTextBased?.()) return null;
  try {
    return await channel.send(payload(container));
  } catch {
    return null;
  }
}

export function progressBar(current, target, size = 12) {
  const ratio = target <= 0 ? 0 : Math.min(1, current / target);
  const filled = Math.round(ratio * size);
  return `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, size - filled))} ${Math.floor(ratio * 100)}%`;
}

export function timestamp(date, style = 'R') {
  return `<t:${Math.floor(new Date(date).getTime() / 1000)}:${style}>`;
}
