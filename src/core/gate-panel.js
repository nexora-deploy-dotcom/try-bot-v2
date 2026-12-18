/**
 * The Gate panel: ornament header, «البوابة» banner, the intro lines, the section
 * buttons and the ornament footer — one container, three real attachments.
 *
 * Built here so both the `/gate` command and the one-off posting script produce
 * identical panels. The art is served by the bot's web app and referenced by URL.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { brand } from './brand.js';
import { config } from '../config.js';
import { V2 } from './ui.js';

export const GATE_SECTIONS = [
  { label: 'القوانين', channel: 'القوانين' },
  { label: 'الأدوار', channel: 'الأدوار' },
  { label: 'التحقق', channel: 'التحقق' },
  { label: 'الأوامر', channel: 'الأوامر' },
  { label: 'الألعاب', channel: 'الألعاب' },
];

/**
 * @param {import('discord.js').Guild} guild
 * @param {{ sections?: {label:string, channel:string}[] }} [opts]
 */
export async function buildGatePanel(guild, { sections = GATE_SECTIONS } = {}) {
  // Components v2 media drops silently when files ride along on the same message,
  // so the art is served by the bot's own web app and referenced by URL.
  const art = (name) => `${config.publicUrl}/art/${name}`;

  const container = new ContainerBuilder().setAccentColor(brand.colors.primary);
  container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: art('gate-header.png') } }));
  container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: art('gate-banner.png') } }));
  container.addTextDisplayComponents(
    new TextDisplayBuilder({
      content:
        '### أهلاً بيك في TRY\nمن هنا تبدأ: اقرأ القوانين، خد أدوارك، وتحقق من حسابك — كل حاجة في مكانها.',
    }),
  );
  container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
  container.addTextDisplayComponents(
    new TextDisplayBuilder({
      content:
        '**1.** القوانين أول حاجة — أي مخالفة ليها عواقب.\n' +
        '**2.** الأدوار تختارها بنفسك من روم الأدوار.\n' +
        '**3.** التحقق بيحمي السيرفر من الحسابات الوهمية.',
    }),
  );

  const buttons = sections
    .map((s) => {
      const channel = guild.channels.cache.find((c) => c.name?.includes(s.channel));
      return channel
        ? new ButtonBuilder()
            .setStyle(ButtonStyle.Link)
            .setLabel(s.label)
            .setURL(`https://discord.com/channels/${guild.id}/${channel.id}`)
        : null;
    })
    .filter(Boolean);
  if (buttons.length) container.addActionRowComponents(new ActionRowBuilder().addComponents(buttons));

  container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
  container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: art('gate-footer.png') } }));

  return { components: [container], flags: V2 };
}
