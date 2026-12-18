import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ButtonStyle,
  AttachmentBuilder,
} from 'discord.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { brand } from '../../core/brand.js';
import { card, ok, fail, reply, row, button, payload } from '../../core/ui.js';
import { requirePerm } from '../../core/permissions.js';
import { getSection, setSection } from '../../db/guild-config.js';
import { one, query } from '../../db/pool.js';
import { quoteCard } from '../../core/cards.js';
import { log } from '../../core/logger.js';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, 'data');

let hadiths = [];
let duas = [];
let quiz = [];
let surahs = [];

async function loadData() {
  const read = async (name) => {
    try {
      return JSON.parse(await readFile(join(dataDir, name), 'utf8'));
    } catch (err) {
      log.warn(`islamic data ${name} missing: ${err.message}`);
      return [];
    }
  };
  hadiths = await read('hadith.json');
  duas = await read('duas.json');
  quiz = await read('quiz.json');
}

async function loadSurahs() {
  if (surahs.length) return surahs;
  try {
    const res = await fetch('https://api.alquran.cloud/v1/surah');
    const json = await res.json();
    surahs = json.data.map((s) => ({ number: s.number, name: s.name, englishName: s.englishName, ayahs: s.numberOfAyahs }));
  } catch (err) {
    log.warn('surah list failed', err.message);
    surahs = [];
  }
  return surahs;
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

async function ayah(ref) {
  const res = await fetch(`https://api.alquran.cloud/v1/ayah/${encodeURIComponent(ref)}/editions/quran-uthmani,ar.alafasy`);
  if (!res.ok) throw new Error(`quran api ${res.status}`);
  const json = await res.json();
  if (json.code !== 200) throw new Error(json.data ?? 'quran api error');
  const [text, audio] = json.data;
  return {
    text: text.text,
    surah: text.surah.name,
    surahNumber: text.surah.number,
    ayah: text.numberInSurah,
    audio: audio.audio,
    page: text.page,
  };
}

function hadithCard(h) {
  return card({
    title: `${brand.emoji.book} ${h.category}`,
    body: `> ${h.text.replace(/\n/g, '\n> ')}`,
    fields: [
      `**التخريج:** ${h.attribution} - ${h.grade}`,
      h.reference ? `**المرجع:** ${h.reference}` : null,
      `[اقرأ الحديث كامل مع الشرح](${h.url})`,
    ].filter(Boolean),
    accent: brand.colors.islamic,
    footer: 'الموسوعة الحديثية - IslamHouse',
  });
}

function duaCard(d) {
  return card({
    title: `${brand.emoji.dua} ${d.door}`,
    body: `> ${d.text.replace(/\n/g, '\n> ')}`,
    fields: [d.repeat > 1 ? `**تُقال ${d.repeat} مرات**` : null, `**المصدر:** ${d.source}`].filter(Boolean),
    accent: brand.colors.islamic,
    footer: 'حصن المسلم',
  });
}

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('quran')
      .setDescription('آية من القرآن الكريم')
      .addStringOption((o) => o.setName('surah').setDescription('اسم أو رقم السورة').setAutocomplete(true))
      .addIntegerOption((o) => o.setName('ayah').setDescription('رقم الآية').setMinValue(1).setMaxValue(286)),
    async run(interaction) {
      const surahInput = interaction.options.getString('surah');
      const ayahInput = interaction.options.getInteger('ayah');
      await interaction.deferReply();
      try {
        let ref;
        if (!surahInput) {
          const list = await loadSurahs();
          const s = pick(list);
          ref = `${s.number}:${1 + Math.floor(Math.random() * s.ayahs)}`;
        } else {
          const num = Number(surahInput);
          const list = await loadSurahs();
          const found = Number.isFinite(num) && num > 0 ? list.find((s) => s.number === num) : list.find((s) => s.name.includes(surahInput));
          ref = `${found?.number ?? 1}:${ayahInput ?? 1}`;
        }
        const a = await ayah(ref);
        const container = card({
          title: `${brand.emoji.book} ${a.surah} - آية ${a.ayah}`,
          body: `> ${a.text}`,
          fields: [`**الرابط:** [سورة ${a.surah} في القرآن الكريم](https://quran.com/${a.surahNumber}/${a.ayah})`],
          accent: brand.colors.islamic,
          footer: 'النص العثماني - alquran.cloud',
        });
        const files = [];
        if (a.audio) files.push(new AttachmentBuilder(a.audio, { name: 'ayah.mp3' }));
        return interaction.editReply({ components: [container], files, flags: 32768 });
      } catch (err) {
        log.warn('quran command failed', err.message);
        return interaction.editReply({ content: 'مش قادر أجيب الآية دلوقتي، جرّب تاني.' });
      }
    },
    async autocomplete(interaction) {
      const list = await loadSurahs();
      const q = (interaction.options.getFocused() ?? '').toLowerCase();
      const choices = list
        .filter((s) => !q || s.name.includes(q) || s.englishName.toLowerCase().includes(q) || String(s.number) === q)
        .slice(0, 25)
        .map((s) => ({ name: `${s.number}. ${s.name}`, value: String(s.number) }));
      return interaction.respond(choices);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('hadith')
      .setDescription('حديث صحيح مع تخريجه')
      .addStringOption((o) =>
        o.setName('category').setDescription('التصنيف').setAutocomplete(true),
      ),
    async run(interaction) {
      if (!hadiths.length) await loadData();
      if (!hadiths.length) return fail(interaction, 'البيانات مش موجودة', 'ملف الأحاديث مش محمّل.');
      const category = interaction.options.getString('category');
      const pool = category ? hadiths.filter((h) => h.category === category) : hadiths;
      const h = pick(pool.length ? pool : hadiths);
      await interaction.deferReply();
      return interaction.editReply(payload(hadithCard(h)));
    },
    async autocomplete(interaction) {
      if (!hadiths.length) await loadData();
      const cats = [...new Set(hadiths.map((h) => h.category))];
      const q = interaction.options.getFocused() ?? '';
      return interaction.respond(cats.filter((c) => c.includes(q)).slice(0, 25).map((c) => ({ name: c, value: c })));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('dua')
      .setDescription('دعاء من حصن المسلم')
      .addStringOption((o) => o.setName('door').setDescription('باب الدعاء').setAutocomplete(true)),
    async run(interaction) {
      if (!duas.length) await loadData();
      if (!duas.length) return fail(interaction, 'البيانات مش موجودة', 'ملف الأدعية مش محمّل.');
      const door = interaction.options.getString('door');
      const pool = door ? duas.filter((d) => d.door === door) : duas;
      const d = pick(pool.length ? pool : duas);
      await interaction.deferReply();
      return interaction.editReply(payload(duaCard(d)));
    },
    async autocomplete(interaction) {
      if (!duas.length) await loadData();
      const doors = [...new Set(duas.map((d) => d.door))];
      const q = interaction.options.getFocused() ?? '';
      return interaction.respond(doors.filter((d) => d.includes(q)).slice(0, 25).map((d) => ({ name: d.slice(0, 100), value: d.slice(0, 100) })));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('quiz')
      .setDescription('سؤال ديني مع الإجابة')
      .addSubcommand((s) => s.setName('start').setDescription('سؤال عشوائي'))
      .addSubcommand((s) => s.setName('score').setDescription('نقاطك'))
      .addSubcommand((s) => s.setName('top').setDescription('أعلى النقاط')),
    async run(interaction) {
      const sub = interaction.options.getSubcommand();
      if (sub === 'score' || sub === 'top') {
        if (sub === 'score') {
          const row_ = await one('SELECT * FROM quiz_scores WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, interaction.user.id]);
          return reply(interaction, card({
            title: `${brand.emoji.quiz} نقاطك`,
            body: `**صح:** ${row_?.correct ?? 0}\n**إجمالي:** ${row_?.total ?? 0}\n**أطول سلسلة:** ${row_?.best_streak ?? 0}`,
            accent: brand.colors.islamic,
          }));
        }
        const rows = await query(
          'SELECT user_id, correct, total, best_streak FROM quiz_scores WHERE guild_id = $1 ORDER BY correct DESC LIMIT 10',
          [interaction.guildId],
        );
        return reply(interaction, card({
          title: `${brand.emoji.quiz} أعلى النقاط`,
          body: rows.rows.length
            ? rows.rows.map((r, i) => `\`${i + 1}\` <@${r.user_id}> - ${r.correct}/${r.total} (أطول سلسلة ${r.best_streak})`).join('\n')
            : 'لسه محدش جاوب.',
          accent: brand.colors.islamic,
        }));
      }

      if (!quiz.length) await loadData();
      if (!quiz.length) return fail(interaction, 'الأسئلة مش موجودة', 'ملف الأسئلة مش محمّل.');
      const q = pick(quiz);
      const options = q.options.map((opt, i) => ({ label: opt.slice(0, 100), value: String(i) }));
      const container = card({
        title: `${brand.emoji.quiz} ${q.question}`,
        body: 'اختار الإجابة الصح 👇',
        rows: [
          row(...options.slice(0, 4).map((o, i) => button(`islam:answer:${q.id}:${o.value}`, o.label, ButtonStyle.Secondary))),
        ],
        accent: brand.colors.islamic,
        footer: 'المصدر بيظهر بعد الإجابة',
      });
      return reply(interaction, container, { ephemeral: false });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('islamic')
      .setDescription('إعدادات النظام الإسلامي')
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addSubcommand((s) =>
        s
          .setName('channel')
          .setDescription('روم الآية والحديث اليومي')
          .addChannelOption((o) => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText)),
      )
      .addSubcommand((s) =>
        s
          .setName('daily')
          .setDescription('تشغيل/إيقاف الآية والحديث اليومي'),
      )
      .addSubcommand((s) =>
        s
          .setName('hour')
          .setDescription('ساعة النشر اليومي (بتوقيت القاهرة)')
          .addIntegerOption((o) => o.setName('hour').setDescription('0-23').setRequired(true).setMinValue(0).setMaxValue(23)),
      ),
    async run(interaction) {
      if (!(await requirePerm(interaction, { adminOnly: true }))) return;
      const sub = interaction.options.getSubcommand();
      const cfg = await getSection(interaction.guildId, 'islamic');
      if (sub === 'channel') {
        const channel = interaction.options.getChannel('channel');
        await setSection(interaction.guildId, 'islamic', { channel: channel?.id ?? null });
        return ok(interaction, 'تم', channel ? `المحتوى اليومي هينزل في ${channel}.` : 'الروم اتشال.');
      }
      if (sub === 'daily') {
        await setSection(interaction.guildId, 'islamic', { dailyVerse: !cfg.dailyVerse, dailyHadith: !cfg.dailyHadith });
        return ok(interaction, 'تم', !cfg.dailyVerse ? 'الآية والحديث اليومي اتشغّلوا.' : 'الآية والحديث اليومي اتوقفوا.');
      }
      if (sub === 'hour') {
        await setSection(interaction.guildId, 'islamic', { dailyHour: interaction.options.getInteger('hour') });
        return ok(interaction, 'تم', `النشر اليومي الساعة ${interaction.options.getInteger('hour')}:00.`);
      }
    },
  },
];

export default {
  name: 'islamic',
  commands,

  async onReady() {
    await loadData();
    log.info(`islamic content loaded: ${hadiths.length} hadiths, ${duas.length} duas, ${quiz.length} quiz questions`);
  },

  async onButton(interaction) {
    if (!interaction.customId.startsWith('islam:answer:')) return;
    const [, , qid, choice] = interaction.customId.split(':');
    const q = quiz.find((x) => String(x.id) === String(qid));
    if (!q) return fail(interaction, 'السؤال مش موجود', 'جرّب /quiz تاني.');
    const correct = Number(choice) === q.answer;
    const row_ = await one(
      `INSERT INTO quiz_scores (guild_id, user_id, correct, total, streak, best_streak)
       VALUES ($1,$2,$3,1,$4,$4)
       ON CONFLICT (guild_id, user_id) DO UPDATE
         SET correct = quiz_scores.correct + $3,
             total = quiz_scores.total + 1,
             streak = CASE WHEN $3 = 1 THEN quiz_scores.streak + 1 ELSE 0 END,
             best_streak = GREATEST(quiz_scores.best_streak, CASE WHEN $3 = 1 THEN quiz_scores.streak + 1 ELSE quiz_scores.best_streak END)
       RETURNING *`,
      [interaction.guildId, interaction.user.id, correct ? 1 : 0, 1],
    );
    return reply(interaction, card({
      title: correct ? `${brand.emoji.check} إجابة صح` : `${brand.emoji.cross} إجابة غلط`,
      body: `**الإجابة الصح:** ${q.options[q.answer]}\n**المصدر:** ${q.source}`,
      fields: [`نقاطك: ${row_.correct}/${row_.total}`],
      accent: correct ? brand.colors.success : brand.colors.danger,
    }));
  },
};

/** Scheduler hook: post the daily verse + hadith. */
export async function tickDailyIslamic(client) {
  const now = new Date();
  const cairoHour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(now),
  );
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(now);
  for (const guild of client.guilds.cache.values()) {
    const cfg = await getSection(guild.id, 'islamic');
    if (!cfg.enabled || !cfg.channel || cairoHour !== (cfg.dailyHour ?? 8)) continue;
    const channel = guild.channels.cache.get(cfg.channel);
    if (!channel?.isTextBased()) continue;

    if (cfg.dailyVerse) {
      const exists = await one("SELECT 1 FROM islamic_daily WHERE guild_id=$1 AND kind='verse' AND day=$2", [guild.id, day]);
      if (!exists) {
        try {
          const list = await loadSurahs();
          const s = pick(list);
          const a = await ayah(`${s.number}:${1 + Math.floor(Math.random() * s.ayahs)}`);
          const container = card({
            title: `${brand.emoji.book} آية اليوم`,
            body: `> ${a.text}`,
            fields: [`**سورة ${a.surah} - آية ${a.ayah}**`, `[اقرأها في المصحف](https://quran.com/${a.surahNumber}/${a.ayah})`],
            accent: brand.colors.islamic,
            footer: 'النص العثماني - alquran.cloud',
          });
          await channel.send(payload(container)).catch(() => {});
          await query("INSERT INTO islamic_daily (guild_id, kind, day) VALUES ($1,'verse',$2) ON CONFLICT DO NOTHING", [guild.id, day]);
        } catch (err) {
          log.warn('daily verse failed', err.message);
        }
      }
    }

    if (cfg.dailyHadith) {
      const exists = await one("SELECT 1 FROM islamic_daily WHERE guild_id=$1 AND kind='hadith' AND day=$2", [guild.id, day]);
      if (!exists && hadiths.length) {
        const h = pick(hadiths);
        await channel.send(payload(hadithCard(h))).catch(() => {});
        await query("INSERT INTO islamic_daily (guild_id, kind, day) VALUES ($1,'hadith',$2) ON CONFLICT DO NOTHING", [guild.id, day]);
      }
    }
  }
}
