/** Builds the ticket panel exactly as the bot posts it (served banner url). */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, SeparatorBuilder, SeparatorSpacingSize, StringSelectMenuBuilder, TextDisplayBuilder } from 'discord.js';
import { brand } from '../src/core/brand.js';
import { config } from '../src/config.js';
import { defaultGuildConfig } from '../src/core/brand.js';

export async function buildTicketPanel(guild) {
  const types = defaultGuildConfig.tickets.types ?? [];
  const container = new ContainerBuilder().setAccentColor(brand.colors.primary);
  container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems({ media: { url: `${config.publicUrl}/art/banner-ticket.jpg` } }));
  container.addTextDisplayComponents(new TextDisplayBuilder({ content: '### هنا تذكرة الدعم الفني لمساعدتك\n-# فريق الدعم جاهز يساعدك في أسرع وقت 🎧' }));
  container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
  container.addTextDisplayComponents(new TextDisplayBuilder({ content: 'يرجى اختيار القسم المناسب لمساعدتك بأفضل شكل 👇' }));
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('ticket:create')
        .setPlaceholder('اختر نوع التكت...')
        .addOptions(types.slice(0, 25).map((t) => ({ label: t.label.slice(0, 100), value: t.id, description: t.description?.slice(0, 100), emoji: t.emoji }))),
    ),
  );
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket:rules').setLabel('القوانين').setStyle(ButtonStyle.Secondary).setEmoji('📜')),
  );
  container.addTextDisplayComponents(new TextDisplayBuilder({ content: `-# ${brand.footer}` }));
  return { components: [container], flags: 1 << 15 };
}
