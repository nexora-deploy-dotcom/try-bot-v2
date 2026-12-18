/** Which settings the dashboard exposes, per system. Paths are dot-paths inside guild_config. */
export const SECTIONS = {
  overview: { title: 'نظرة عامة', desc: 'حالة السيرفر والأنظمة', fields: [] },
  welcome: {
    title: 'الترحيب والوداع',
    desc: 'كارت الترحيب بصورة العضو، ورسالة الوداع.',
    fields: [
      { path: 'enabled', label: 'تشغيل نظام الترحيب', type: 'toggle' },
      { path: 'channel', label: 'روم الترحيب', type: 'channel' },
      { path: 'message', label: 'نص الترحيب', type: 'textarea', hint: 'المتغيرات: {user} {member} {user.name} {server} {count} {rules} {support} {created}' },
      { path: 'rulesChannel', label: 'روم القوانين', type: 'channel' },
      { path: 'supportChannel', label: 'روم التذاكر', type: 'channel' },
      { path: 'card', label: 'إظهار كارت الصورة', type: 'toggle' },
      { path: 'dm', label: 'إرسال ترحيب في الخاص', type: 'toggle' },
      { path: 'leave.enabled', label: 'تشغيل رسالة الوداع', type: 'toggle' },
      { path: 'leave.channel', label: 'روم الوداع', type: 'channel' },
      { path: 'leave.message', label: 'نص الوداع', type: 'textarea' },
      { path: 'leave.card', label: 'كارت صورة في الوداع', type: 'toggle' },
    ],
  },
  roles: {
    title: 'الرتب',
    desc: 'الرتب التلقائية للأعضاء الجدد ولوحة الرتب التفاعلية.',
    fields: [
      { path: 'reactionRolesEnabled', label: 'تفعيل رتب الرياكشن', type: 'toggle' },
      { path: 'panelChannelId', label: 'روم لوحة الرتب', type: 'channel', readonly: true, hint: 'اللوحة بتتعمل بأمر /roles panel' },
    ],
  },
  tagrole: {
    title: 'رتبة التاج',
    desc: 'رتبة تلقائية لأي عضو يحط تاج السيرفر في حالته.',
    fields: [
      { path: 'enabled', label: 'تشغيل النظام', type: 'toggle' },
      { path: 'tag', label: 'التاج المطلوب', type: 'text', hint: 'مثال: TRY أو .try' },
      { path: 'roleId', label: 'الرتبة', type: 'role' },
      { path: 'checkMinutes', label: 'كل كام دقيقة يفحص', type: 'number', min: 5, max: 240 },
    ],
  },
  levels: {
    title: 'المستويات',
    desc: 'خبرة لكل رسالة، كارت رانك، ليدربورد ورتب مستويات.',
    fields: [
      { path: 'enabled', label: 'تشغيل الخبرة', type: 'toggle' },
      { path: 'announce', label: 'إعلان المستويات الجديدة', type: 'toggle' },
      { path: 'announceChannel', label: 'روم الإعلانات', type: 'channel' },
      { path: 'xpMin', label: 'أقل XP للرسالة', type: 'number', min: 1, max: 100 },
      { path: 'xpMax', label: 'أعلى XP للرسالة', type: 'number', min: 1, max: 200 },
      { path: 'cooldownSeconds', label: 'ثواني بين كل XP', type: 'number', min: 0, max: 3600 },
    ],
  },
  giveaway: {
    title: 'السحوبات',
    desc: 'السحوبات بتتعمل بأمر /giveaway من صاحب السيرفر بس.',
    fields: [
      { path: 'channel', label: 'روم الهدايا', type: 'channel' },
      { path: 'defaultWinners', label: 'عدد الفائزين الافتراضي', type: 'number', min: 1, max: 20 },
      { path: 'defaultHours', label: 'مدة السحب الافتراضية (ساعات)', type: 'number', min: 1, max: 720 },
      { path: 'minAccountDays', label: 'أقل عمر حساب للمشاركة (أيام)', type: 'number', min: 0, max: 365 },
      { path: 'minMemberMinutes', label: 'أقل مدة في السيرفر (دقايق)', type: 'number', min: 0, max: 10080 },
      { path: 'inviteGuardDays', label: 'أقل عمر حساب للدعوة المتأكدة (أيام)', type: 'number', min: 0, max: 90 },
    ],
  },
  tickets: {
    title: 'التذاكر',
    desc: 'نظام التذاكر المرقّم مع الاستلام ونسخة المحادثة.',
    fields: [
      { path: 'enabled', label: 'تشغيل التذاكر', type: 'toggle' },
      { path: 'categoryId', label: 'كاتيجوري التذاكر', type: 'category' },
      { path: 'staffRoleId', label: 'رتبة فريق الدعم', type: 'role' },
      { path: 'logChannelId', label: 'روم سجل التذاكر', type: 'channel' },
      { path: 'transcriptChannelId', label: 'روم نسخ المحادثات', type: 'channel' },
    ],
  },
  applications: {
    title: 'التقديمات',
    desc: 'نماذج تقديم مع مراجعة وقبول تلقائي.',
    fields: [
      { path: 'enabled', label: 'تشغيل التقديمات', type: 'toggle' },
      { path: 'reviewChannelId', label: 'روم مراجعة التقديمات', type: 'channel' },
    ],
  },
  quote: {
    title: 'الاقتباسات',
    desc: 'اقتباسات بكروت صور جاهزة للنشر.',
    fields: [
      { path: 'enabled', label: 'تشغيل الاقتباسات', type: 'toggle' },
      { path: 'channel', label: 'روم الاقتباسات', type: 'channel' },
    ],
  },
  islamic: {
    title: 'المحتوى الإسلامي',
    desc: 'آيات وأحاديث صحيحة وأدعية وأسئلة - كلها بمصادرها.',
    fields: [
      { path: 'enabled', label: 'تشغيل النظام', type: 'toggle' },
      { path: 'channel', label: 'روم الآية والحديث اليومي', type: 'channel' },
      { path: 'dailyVerse', label: 'آية يومية', type: 'toggle' },
      { path: 'dailyHadith', label: 'حديث يومي', type: 'toggle' },
      { path: 'dailyHour', label: 'ساعة النشر (بتوقيت القاهرة)', type: 'number', min: 0, max: 23 },
    ],
  },
  ai: {
    title: 'الشات الذكي',
    desc: 'ذكاء اصطناعي مجاني (Groq) في روم مخصص أو بالمنشن.',
    fields: [
      { path: 'enabled', label: 'تشغيل الشات الذكي', type: 'toggle' },
      { path: 'persona', label: 'شخصية البوت', type: 'textarea', hint: 'تعليمات للبوت عن طريقة كلامه وردوده' },
      { path: 'dailyLimit', label: 'حد الرسائل اليومي لكل عضو', type: 'number', min: 1, max: 500 },
    ],
  },
  news: {
    title: 'الأخبار',
    desc: 'أخبار تلقائية من مصادر RSS (مجانية).',
    fields: [
      { path: 'enabled', label: 'تشغيل الأخبار', type: 'toggle' },
      { path: 'intervalMinutes', label: 'كل كام دقيقة يسحب الأخبار', type: 'number', min: 10, max: 240 },
    ],
  },
  logs: {
    title: 'السجلات وحماية الروابط',
    desc: 'سجل كامل لكل حركة في السيرفر، ومنع الروابط المزعجة.',
    fields: [
      { path: 'enabled', label: 'تشغيل السجلات', type: 'toggle' },
      { path: 'channel', label: 'روم السجلات', type: 'channel' },
      { path: 'events.messageDelete', label: 'حذف رسالة', type: 'toggle' },
      { path: 'events.messageEdit', label: 'تعديل رسالة', type: 'toggle' },
      { path: 'events.memberJoin', label: 'دخول عضو', type: 'toggle' },
      { path: 'events.memberLeave', label: 'خروج عضو', type: 'toggle' },
      { path: 'events.memberUpdate', label: 'تغيير رتب/اسم عضو', type: 'toggle' },
      { path: 'events.roleUpdate', label: 'تغيير رتبة', type: 'toggle' },
      { path: 'events.channelUpdate', label: 'تغيير روم', type: 'toggle' },
      { path: 'events.voice', label: 'حركة الرومات الصوتية', type: 'toggle' },
      { path: 'events.ban', label: 'حظر/رفع حظر', type: 'toggle' },
      { path: 'linkProtection.enabled', label: 'حماية الروابط', type: 'toggle' },
      { path: 'linkProtection.allowInvites', label: 'السماح بدعوات ديسكورد', type: 'toggle' },
      { path: 'linkProtection.whitelist', label: 'دومينات مسموحة', type: 'list', hint: 'دومين في كل سطر، مثال: youtube.com' },
    ],
  },
  admin: {
    title: 'الإدارة',
    desc: 'إعدادات المودريشن.',
    fields: [
      { path: 'modLogChannel', label: 'روم سجل الإدارة', type: 'channel' },
      { path: 'warnThreshold', label: 'عدد التحذيرات قبل الإسكات', type: 'number', min: 1, max: 20 },
    ],
  },
};

export function getField(settings, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), settings);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  let cur = obj;
  for (const key of keys.slice(0, -1)) {
    if (typeof cur[key] !== 'object' || cur[key] === null) cur[key] = {};
    cur = cur[key];
  }
  cur[keys[keys.length - 1]] = value;
  return obj;
}
