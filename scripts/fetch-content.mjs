/**
 * Builds the offline religious-content datasets.
 *
 * Sources (both are established, published collections - nothing is generated):
 *  - hadeethenc.com  (الموسوعة الحديثية - IslamHouse): authentic hadiths with
 *    attribution, grade and reference for every single item.
 *  - hisnmuslim.com  (حصن المسلم - Hisn al-Muslim adhkar collection).
 *
 * Run: node scripts/fetch-content.mjs
 * Output: src/systems/islamic/data/{hadith,duas}.json
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'src', 'systems', 'islamic', 'data');

const UA = { 'User-Agent': 'TRY-BOT/2.0 (+community bot content builder)' };
const GOOD_GRADES = ['صحيح', 'حسن', 'صحيح لغيره', 'حسن لغيره', 'صحيح غريب', 'حسن صحيح'];

async function getJson(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  const text = await res.text();
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

async function buildHadith() {
  const categories = await getJson('https://hadeethenc.com/api/v1/categories/list/?language=ar');
  const top = categories.filter((c) => !c.parent_id && Number(c.hadeeths_count) > 0);
  console.log(`categories: ${top.length}`);

  const seen = new Set();
  const out = [];
  for (const cat of top) {
    let page = 1;
    let kept = 0;
    while (kept < 40 && page <= 8) {
      let list;
      try {
        list = await getJson(
          `https://hadeethenc.com/api/v1/hadeeths/list/?language=ar&category_id=${cat.id}&page=${page}&per_page=20`,
        );
      } catch (err) {
        console.warn(`  skip ${cat.title}: ${err.message}`);
        break;
      }
      const items = list?.data ?? [];
      if (!items.length) break;
      for (const item of items) {
        if (seen.has(item.id)) continue;
        let full;
        try {
          full = await getJson(`https://hadeethenc.com/api/v1/hadeeths/one/?language=ar&id=${item.id}`);
        } catch {
          continue;
        }
        const text = String(full.hadeeth ?? '').trim();
        if (text.length < 90 || text.length > 900) continue;
        if (!GOOD_GRADES.some((g) => String(full.grade ?? '').includes(g))) continue;
        seen.add(item.id);
        out.push({
          id: String(full.id),
          category: cat.title,
          text,
          attribution: full.attribution ?? '',
          grade: full.grade ?? '',
          reference: String(full.reference ?? '').split('\n')[0],
          explanation: String(full.explanation ?? '').slice(0, 700),
          url: `https://hadeethenc.com/ar/browse/hadeeth/${full.id}`,
        });
        kept++;
        if (kept >= 40) break;
      }
      page++;
    }
    console.log(`  ${cat.title}: kept ${kept}`);
  }
  await writeFile(join(outDir, 'hadith.json'), JSON.stringify(out, null, 1), 'utf8');
  console.log(`hadith.json: ${out.length} entries`);
  return out.length;
}

async function buildDuas() {
  const doors = await getJson('https://www.hisnmuslim.com/api/ar/husn_ar.json');
  const list = doors['العربية'] ?? [];
  console.log(`dua doors: ${list.length}`);
  const out = [];
  for (const door of list) {
    let data;
    try {
      data = await getJson(door.TEXT);
    } catch (err) {
      console.warn(`  skip door ${door.ID}: ${err.message}`);
      continue;
    }
    const doorTitle = Object.keys(data)[0];
    const items = data[doorTitle] ?? [];
    for (const item of items) {
      const text = String(item.ARABIC_TEXT ?? '').trim();
      if (!text || text.length > 1400) continue;
      out.push({
        door: doorTitle,
        text,
        repeat: Number(item.REPEAT) || 1,
        source: `حصن المسلم - ${doorTitle}`,
      });
    }
  }
  await writeFile(join(outDir, 'duas.json'), JSON.stringify(out, null, 1), 'utf8');
  console.log(`duas.json: ${out.length} entries`);
  return out.length;
}

await mkdir(outDir, { recursive: true });
const h = await buildHadith();
const d = await buildDuas();
console.log(`done: ${h} hadiths, ${d} duas`);
