/**
 * Gate system: the /gate command publishes (or republishes) the Gate panel.
 * Owner or Manage Server only, one panel per channel by design.
 */
import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { buildGatePanel } from '../../core/gate-panel.js';
import { card, fail, ok, reply } from '../../core/ui.js';

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('gate')
      .setDescription('بانل البوابة (هيدر + بانر + أقسام + فوتر)')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('post')
          .setDescription('نشر البانل في روم')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم (افتراضي: القوانين)').addChannelTypes(ChannelType.GuildText)),
      ),
    async run(interaction) {
      const isOwner = interaction.guild.ownerId === interaction.user.id;
      const canManage = interaction.member.permissions.has(PermissionFlagsBits.ManageGuild);
      if (!isOwner && !canManage) return fail(interaction, 'مش مسموح', 'نشر البوابة لصاحب السيرفر أو من عنده Manage Server.');
      if (interaction.options.getSubcommand() !== 'post') return;

      await interaction.deferReply({ ephemeral: true });
      await interaction.guild.channels.fetch().catch(() => {});
      const target =
        interaction.options.getChannel('channel') ??
        interaction.guild.channels.cache.find((c) => c.name?.includes('القوانين')) ??
        interaction.channel;
      const panel = await buildGatePanel(interaction.guild);
      const message = await target.send(panel);
      return reply(
        interaction,
        card({
          title: 'البوابة اتنشرت',
          body: `الروم: <#${target.id}>\nالرسالة: ${message.url}`,
          accent: 0x2ecc71,
        }),
      );
    },
  },
];

export default { name: 'gate', commands };
