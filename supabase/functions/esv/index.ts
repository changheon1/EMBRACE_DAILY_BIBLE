// 영어 ESV 본문을 가져오는 서버 함수. API 키를 앱에 노출하지 않기 위해 필요합니다.
// Supabase > Edge Functions > Secrets 에 ESV_API_KEY 를 넣어 주세요.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const inRange = (n: unknown, lo: number, hi: number): n is number =>
  Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user) return reply({ error: "login required" }, 401);

  const key = Deno.env.get("ESV_API_KEY");
  if (!key) return reply({ error: "ESV_API_KEY is not set" }, 503);

  const b = await req.json().catch(() => ({}));
  const endVerse = b.end_verse ?? 999;
  if (!inRange(b.book, 1, 66) || !inRange(b.start_chapter, 1, 150) || !inRange(b.end_chapter, b.start_chapter, 150) ||
      b.end_chapter - b.start_chapter > 10 || !inRange(b.start_verse, 1, 200) || !inRange(endVerse, 1, 999)) {
    return reply({ error: "bad reference" }, 400);
  }

  const id = (c: number, v: number) => `${b.book}`.padStart(2, "0") + `${c}`.padStart(3, "0") + `${v}`.padStart(3, "0");
  const q = new URLSearchParams({
    q: `${id(b.start_chapter, b.start_verse)}-${id(b.end_chapter, endVerse)}`,
    "include-passage-references": "false", "include-footnotes": "false", "include-headings": "false",
    "include-short-copyright": "false", "include-verse-numbers": "true", "include-first-verse-numbers": "true",
  });
  const res = await fetch(`https://api.esv.org/v3/passage/text/?${q}`, { headers: { Authorization: `Token ${key}` } });
  if (!res.ok) return reply({ error: `ESV ${res.status}` }, 502);

  const text = ((await res.json()).passages ?? []).join("\n");
  const parts = text.split(/\[(\d+)\]/).slice(1);
  const verses = [];
  let chapter = b.start_chapter, last = 0;
  for (let i = 0; i < parts.length; i += 2) {
    const verse = Number(parts[i]);
    if (verse <= last) chapter++;
    last = verse;
    verses.push({ chapter, verse, text: parts[i + 1].replace(/\s+/g, " ").trim() });
  }
  return reply({ verses });
});
