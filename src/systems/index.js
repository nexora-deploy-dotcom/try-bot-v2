import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MessageFlags,
  SeparatorSpacingSize,
} from 'discord.js';
import { brand } from '../core/brand.js';
import { card, reply, payload } from '../core/ui.js';
import { registerJob } from '../core/scheduler.js';

import admin from './admin/index.js';
import logs from './logs/index.js';
import welcome from './welcome/index.js';
import roles from './roles/index.js';
import tickets from './tickets/index.js';
import levels from './levels/index.js';
import giveaway, { tickGiveaways } from './giveaway/index.js';
import tagrole, { tickTagRole } from './tagrole/index.js';
import quote from './quote/index.js';
import applications from './applications/index.js';
import islamic, { tickDailyIslamic } from './islamic/index.js';
import ai from './ai/index.js';
import news, { tickNews } from './news/index.js';

const SYSTEMS = [
  { id: 'admin', label: 'الإدارة والمودريشن', desc: 'ban, kick, timeout, warn, purge, lock, cases', emoji: '🛡️' },
  { id: 'logs', label: 'السجلات وحماية الروابط', desc: 'سجل كامل للسيرفر + منع الروابط والدعوات', emoji: '📋' },
  { id: 'welcome', label: 'الترحيب والوداع', desc: 'كارت ترحيب بصورة العضو + رسالة وداع', emoji: '👋' },
  { id: 'roles', label: 'الرتب', desc: 'رتب تلقائية + لوحة رتب + رتب بالرياكشن', emoji: '🎭' },
  { id: 'tagrole', label: 'رتبة التاج', desc: 'رتبة تلقائية لمن يحط تاج السيرفر في حالته', emoji: '🏷️' },
  { id: 'levels', label: 'المستويات', desc: 'XP لكل رسالة + كارت رانك + ليدربورد + رتب مستويات', emoji: '📈' },
  { id: 'giveaway', label: 'السحوبات', desc: 'سحوبات بشروط ومشاركين وسحب تاني', emoji: '🎁' },
  { id: 'tickets', label: 'التذاكر', desc: 'تذاكر مرقّمة بأنواع، استلام، إضافة، نسخة محادثة', emoji: '🎫' },
  { id: 'applications', label: 'التقديمات', desc: 'نماذج تقديم ومراجعة وقبول/رفض تلقائي', emoji: '📨' },
  { id: 'quote', label: 'الاقتباسات', desc: 'اقتباسات بكروت صور', emoji: '❝' },
  { id: 'islamic', label: 'المحتوى الإسلامي', desc: 'قرآن، أحاديث صحيحة، أدعية، أسئلة', emoji: '📖' },
  { id: 'ai', label: 'الشات الذكي', desc: 'ذكاء اصطناعي مجاني في روم أو بالمنشن', emoji: '🤖' },
  { id: 'news', label: 'الأخبار', desc: 'أخبار تلقائية من مصادر RSS', emoji: '📰' },
];

function helpCard() {
  const container = new ContainerBuilder().setAccentColor(brand.colors.primary);
  container.addTextDisplayComponents(
    new TextDisplayBuilder({ content: `# ${brand.name}\nبوت كامل لإدارة مجتمع ${brand.tagline} — كل الأنظمة شغالة مجانًا.` }),
  );
  container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
  for (const s of SYSTEMS) {
    container.addTextDisplayComponents(new TextDisplayBuilder({ content: `${s.emoji} **${s.label}**\n-# ${s.desc}` }));
  }
  container.addSeparatorComponents(new SeparatorBuilder({ divider: true, spacing: SeparatorSpacingSize.Small }));
  container.addTextDisplayComponents(
    new TextDisplayBuilder({ content: '-# الأوامر مكتوبة بالإنجليزي، والردود بالمصري. اعمل `/` وشوف القائمة كاملة.' }),
  );
  return container;
}

const helpCommands = [
  {
    data: new SlashCommandBuilder().setName('help').setDescription('كل أنظمة البوت وأوامرها'),
    async run(interaction) {
      return reply(interaction, helpCard());
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('ping')
      .setDescription('سرعة البوت وحالة الأنظمة')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
    async run(interaction) {
      const ws = interaction.client.ws.ping;
      return reply(interaction, card({
        title: `${brand.emoji.check} البوت شغال`,
        body: `**البينج:** ${ws}ms\n**السيرفرات:** ${interaction.client.guilds.cache.size}\n**الأنظمة:** ${SYSTEMS.length}`,
        accent: brand.colors.success,
      }));
    },
  },
];

const helpSystem = {
  name: 'help',
  commands: helpCommands,
};

export default [
  helpSystem,
  admin,
  logs,
  welcome,
  roles,
  tickets,
  levels,
  giveaway,
  tagrole,
  quote,
  applications,
  islamic,
  ai,
  news,
];

/** Register the recurring work each system needs. Called once the client is ready. */
export function registerSystemJobs(client) {
  registerJob({ name: 'giveaways', everyMs: 30_000, run: () => tickGiveaways(client) });
  registerJob({ name: 'tagrole', everyMs: 15 * 60_000, run: () => tickTagRole(client) });
  registerJob({ name: 'islamic-daily', everyMs: 10 * 60_000, run: () => tickDailyIslamic(client) });
  registerJob({ name: 'news', everyMs: 30 * 60_000, run: () => tickNews(client) });
}

export { SYSTEMS };
