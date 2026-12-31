import { isDay } from './dates.js';

// [한글, 약어, 영어, 코드, 장 수]
export const BOOKS = `창세기,창,Genesis,GEN,50;출애굽기,출,Exodus,EXO,40;레위기,레,Leviticus,LEV,27;민수기,민,Numbers,NUM,36;신명기,신,Deuteronomy,DEU,34;여호수아,수,Joshua,JOS,24;사사기,삿,Judges,JDG,21;룻기,룻,Ruth,RUT,4;사무엘상,삼상,1 Samuel,1SA,31;사무엘하,삼하,2 Samuel,2SA,24;열왕기상,왕상,1 Kings,1KI,22;열왕기하,왕하,2 Kings,2KI,25;역대상,대상,1 Chronicles,1CH,29;역대하,대하,2 Chronicles,2CH,36;에스라,스,Ezra,EZR,10;느헤미야,느,Nehemiah,NEH,13;에스더,에,Esther,EST,10;욥기,욥,Job,JOB,42;시편,시,Psalms,PSA,150;잠언,잠,Proverbs,PRO,31;전도서,전,Ecclesiastes,ECC,12;아가,아,Song of Songs,SNG,8;이사야,사,Isaiah,ISA,66;예레미야,렘,Jeremiah,JER,52;예레미야애가,애,Lamentations,LAM,5;에스겔,겔,Ezekiel,EZK,48;다니엘,단,Daniel,DAN,12;호세아,호,Hosea,HOS,14;요엘,욜,Joel,JOL,3;아모스,암,Amos,AMO,9;오바댜,옵,Obadiah,OBA,1;요나,욘,Jonah,JON,4;미가,미,Micah,MIC,7;나훔,나,Nahum,NAM,3;하박국,합,Habakkuk,HAB,3;스바냐,습,Zephaniah,ZEP,3;학개,학,Haggai,HAG,2;스가랴,슥,Zechariah,ZEC,14;말라기,말,Malachi,MAL,4;마태복음,마,Matthew,MAT,28;마가복음,막,Mark,MRK,16;누가복음,눅,Luke,LUK,24;요한복음,요,John,JHN,21;사도행전,행,Acts,ACT,28;로마서,롬,Romans,ROM,16;고린도전서,고전,1 Corinthians,1CO,16;고린도후서,고후,2 Corinthians,2CO,13;갈라디아서,갈,Galatians,GAL,6;에베소서,엡,Ephesians,EPH,6;빌립보서,빌,Philippians,PHP,4;골로새서,골,Colossians,COL,4;데살로니가전서,살전,1 Thessalonians,1TH,5;데살로니가후서,살후,2 Thessalonians,2TH,3;디모데전서,딤전,1 Timothy,1TI,6;디모데후서,딤후,2 Timothy,2TI,4;디도서,딛,Titus,TIT,3;빌레몬서,몬,Philemon,PHM,1;히브리서,히,Hebrews,HEB,13;야고보서,약,James,JAS,5;베드로전서,벧전,1 Peter,1PE,5;베드로후서,벧후,2 Peter,2PE,3;요한일서,요일,1 John,1JN,5;요한이서,요이,2 John,2JN,1;요한삼서,요삼,3 John,3JN,1;유다서,유,Jude,JUD,1;요한계시록,계,Revelation,REV,22`
  .split(';').map((row) => { const [ko, abbr, en, code, chapters] = row.split(','); return { ko, abbr, en, code, chapters: Number(chapters) }; });

const norm = (s) => s.toLowerCase().replace(/[\s.]/g, '');
const LOOKUP = new Map();
BOOKS.forEach((b, i) => [b.ko, b.abbr, b.en, b.code].forEach((name) => LOOKUP.set(norm(name), i + 1)));
[['psalm', 19], ['songofsolomon', 22]].forEach(([k, v]) => LOOKUP.set(k, v));

export function parseReference(input) {
  const s = input.replace(/요한\s*([123])서/, (_, n) => `요한${'일이삼'[n - 1]}서`).replace(/\([^)]*\)/g, ' ').replace(/[–—~〜～]/g, '-').replace(/：/g, ':')
    .replace(/(?<=\d)\s*[장편]\s*(?=\d)/g, ':').replace(/(?<=\d)\s*[장편절]\s*(?=-|$)/g, '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(\d?\s*\D+?)\s*(\d+)(?:\s*:\s*(\d+))?(?:\s*-\s*(\d+)(?:\s*:\s*(\d+))?)?$/);
  const book = m && LOOKUP.get(norm(m[1]));
  if (!book) return null;
  const [a, b, c, d] = m.slice(2).map((x) => (x === undefined ? null : Number(x)));
  const r = { book, start_chapter: a, start_verse: b ?? 1, end_chapter: a, end_verse: b };
  if (d !== null) { r.end_chapter = c; r.end_verse = d; }
  else if (c !== null && b !== null) r.end_verse = c;
  else if (c !== null) r.end_chapter = c;
  const ok = a >= 1 && r.start_verse >= 1 && r.end_chapter >= a && r.end_chapter <= BOOKS[book - 1].chapters
    && r.end_chapter - a <= 10
    && (r.end_verse === null || (r.end_verse >= 1 && (r.end_chapter > a || r.end_verse >= r.start_verse)));
  return ok ? r : null;
}

// 한 줄에 하루: "2027-01-01 마태복음 1:1-17 | 제목" (엑셀에서 붙여넣은 탭 구분도 가능)
export function parsePlan(text) {
  const byDay = new Map(), errors = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const m = line.match(/^\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?\s*(?:\([^)]*\))?[\s,|]*(.+)$/);
    const day = m && `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    const [ref, ...rest] = m ? m[4].split(/[|\t]/) : [''];
    const parsed = isDay(day) ? parseReference(ref) : null;
    if (!parsed || byDay.has(day)) errors.push({ line: i + 1, text: line.trim(), duplicate: byDay.has(day) });
    else byDay.set(day, { day, ...parsed, title: rest.join(' ').trim().slice(0, 100) || null });
  });
  return { rows: [...byDay.values()], errors };
}

export function formatReference(r, lang) {
  const book = BOOKS[r.book - 1];
  const { start_chapter: a, start_verse: b, end_chapter: c, end_verse: d } = r;
  let range;
  if (b === 1 && d === null) range = (a === c ? `${a}` : `${a}-${c}`) + (lang === 'ko' ? (r.book === 19 ? '편' : '장') : '');
  else if (d === null) range = `${a}:${b}-${a === c ? '' : c}${lang === 'ko' ? '끝' : 'end'}`;
  else if (a === c) range = b === d ? `${a}:${b}` : `${a}:${b}-${d}`;
  else range = `${a}:${b}-${c}:${d}`;
  return `${book[lang]} ${range}`;
}

export const krvLink = (r) => `https://bible.bskorea.or.kr/bible/NKRV/${BOOKS[r.book - 1].code}.${r.start_chapter}`;

export function selectVerses(chapters, r) {
  return chapters.flatMap(({ chapter, verses }) => verses
    .filter((v) => (chapter > r.start_chapter || v.verse >= r.start_verse)
      && (chapter < r.end_chapter || r.end_verse === null || v.verse <= r.end_verse))
    .map((v) => ({ chapter, verse: v.verse, text: v.text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim() })));
}

const cache = new Map();
async function chapter(version, book, n) {
  const key = `${version}/${book}/${n}`;
  if (!cache.has(key)) {
    const load = fetch(`https://bolls.life/get-text/${key}/`, { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' })
      .then(async (res) => {
        const verses = res.ok ? await res.json() : [];
        if (!verses.length) throw new Error(`Bible text ${res.status}`);
        return { chapter: n, verses };
      });
    cache.set(key, load);
    load.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

// KRV = 개역한글, WEB = World English Bible. 둘 다 저작재산권 제한 없이 쓸 수 있는 본문.
export async function loadPassage(version, r) {
  const list = Array.from({ length: r.end_chapter - r.start_chapter + 1 }, (_, i) => r.start_chapter + i);
  const verses = selectVerses(await Promise.all(list.map((n) => chapter(version, r.book, n))), r);
  if (!verses.length) throw new Error('empty passage');
  return verses;
}
