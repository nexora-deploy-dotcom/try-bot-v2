/** Single source of truth for the bot's look. Blue identity, like TRY BOT. */
export const brand = {
  name: 'TRY BOT',
  shortName: 'TRY',
  tagline: 'مجتمع تراي',
  colors: {
    primary: 0x1e6bf1,
    dark: 0x0b1b3a,
    soft: 0x3d8bfd,
    success: 0x2ecc71,
    warning: 0xf1c40f,
    danger: 0xe74c3c,
    muted: 0x2b2d31,
    islamic: 0x1f8a70,
  },
  emoji: {
    check: '✅',
    cross: '❌',
    warn: '⚠️',
    ticket: '🎫',
    gift: '🎁',
    level: '📈',
    star: '⭐',
    quote: '❝',
    book: '📖',
    dua: '🤲',
    quiz: '🧠',
    news: '📰',
    ai: '🤖',
    tag: '🏷️',
    role: '🎭',
    log: '📋',
    shield: '🛡️',
    mail: '📨',
  },
  footer: 'TRY Community',
};

export const defaultGuildConfig = {
  locale: 'ar',
  admin: { modLogChannel: null, mutedRole: null, warnThreshold: 3 },
  logs: {
    enabled: true,
    channel: null,
    events: {
      messageDelete: true,
      messageEdit: true,
      memberJoin: true,
      memberLeave: true,
      memberUpdate: true,
      roleUpdate: true,
      channelUpdate: true,
      voice: true,
      ban: true,
    },
    linkProtection: { enabled: false, action: 'delete', exemptRoles: [], allowInvites: false },
  },
  tagrole: { enabled: false, tag: '', roleId: null, checkMinutes: 15 },
  levels: { enabled: true, xpMin: 15, xpMax: 25, cooldownSeconds: 60, announceChannel: null, announce: true, voiceXpPerMinute: 5 },
  giveaways: { defaultWinners: 1, defaultHours: 24 },
  welcome: {
    enabled: true,
    channel: null,
    rulesChannel: null,
    supportChannel: null,
    message:
      '{user} نوّرت السيرفر 💙\n' +
      '**WELCOME TO TRY ✦**\n' +
      'أصبح العدد (بوجودك) {count}\n' +
      'لا تنسى تشيك القوانين — {rules}\n' +
      'واجهتك مشكلة؟ توجه إلى التذاكر — {support}\n' +
      'سرّنا بمعرفتك، نتمنى لك يوم جميل',
    card: true,
    dm: false,
    leave: { enabled: true, channel: null, message: '**{user}** ساب السيرفر 👋', card: false },
  },
  roles: { autoroles: [], reactionRolesEnabled: true },
  quote: { enabled: true, channel: null },
  islamic: { enabled: true, channel: null, dailyVerse: true, dailyHadith: true, dailyHour: 8, quizChannel: null },
  tickets: {
    enabled: true,
    categoryId: null,
    staffRoleId: null,
    logChannelId: null,
    transcriptChannelId: null,
    types: [
      { id: 'support', label: 'دعم فني', emoji: '🎧', description: 'من هنا تقوم بإنشاء تكت دعم فني' },
      { id: 'reward', label: 'طلب مكافأة', emoji: '🎁', description: 'من هنا تقوم بإنشاء تكت طلب المكافأة' },
      { id: 'apply', label: 'تقديم إدارة', emoji: '📝', description: 'من هنا تقدم لفريق إدارة السيرفر' },
      { id: 'partner', label: 'شراكة', emoji: '🤝', description: 'من هنا تطلب شراكة أو إعلان مع السيرفر' },
      { id: 'report', label: 'إبلاغ عن عضو', emoji: '🚨', description: 'من هنا تبلغ عن مخالفة أو إزعاج' },
    ],
  },
  applications: { enabled: true, reviewChannelId: null },
  ai: { enabled: true, channels: [], persona: '', dailyLimit: 40 },
  news: { enabled: true, feeds: [], intervalMinutes: 30 },
};
