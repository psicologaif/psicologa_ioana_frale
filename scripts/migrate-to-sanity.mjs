/**
 * One-off migration: Google Sheet "articoli" + reviews seed -> Sanity.
 *
 * Usage (Node 22):
 *   node --env-file=.env scripts/migrate-to-sanity.mjs [--dry-run]
 *
 * Required env:
 *   PUBLIC_SANITY_PROJECT_ID, PUBLIC_SANITY_DATASET, SANITY_WRITE_TOKEN,
 *   PUBLIC_GOOGLE_SHEETS_ID, PUBLIC_GOOGLE_SHEETS_API_KEY
 *
 * Idempotent: documents use deterministic _ids, so it can be re-run safely.
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@sanity/client";

const DRY_RUN = process.argv.includes("--dry-run");

const {
  PUBLIC_SANITY_PROJECT_ID,
  PUBLIC_SANITY_DATASET = "production",
  SANITY_WRITE_TOKEN,
  PUBLIC_GOOGLE_SHEETS_ID,
  PUBLIC_GOOGLE_SHEETS_API_KEY,
} = process.env;

for (const [name, value] of Object.entries({
  PUBLIC_SANITY_PROJECT_ID,
  PUBLIC_GOOGLE_SHEETS_ID,
  PUBLIC_GOOGLE_SHEETS_API_KEY,
  ...(DRY_RUN ? {} : { SANITY_WRITE_TOKEN }),
})) {
  if (!value) {
    console.error(`Missing env variable: ${name}`);
    process.exit(1);
  }
}

const client = createClient({
  projectId: PUBLIC_SANITY_PROJECT_ID,
  dataset: PUBLIC_SANITY_DATASET,
  apiVersion: "2025-01-01",
  token: SANITY_WRITE_TOKEN,
  useCdn: false,
});

// ---------- helpers ----------

const key = () => randomUUID().replace(/-/g, "").slice(0, 12);

/** Same slug logic used by the old Google Sheets integration, to keep URLs unchanged. */
function slugify(text) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** DD/MM/YYYY, DD-MM-YYYY or ISO -> YYYY-MM-DD */
function toIsoDate(dateStr) {
  const trimmed = (dateStr || "").trim();
  const m = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    const [, d, mo, y] = m;
    return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const date = new Date(trimmed);
  return isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function decodeEntities(text) {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Fix malformed tags and turn <br> into newlines. */
function normalizeHtml(raw) {
  return (raw || "")
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(strong|em|b|i)\s*\/?\s*>/gi, "</$1>")
    .replace(/<b>/gi, "<strong>")
    .replace(/<\/b>/gi, "</strong>")
    .replace(/<i>/gi, "<em>")
    .replace(/<\/i>/gi, "</em>");
}

function toPlainText(raw) {
  return decodeEntities(normalizeHtml(raw).replace(/<[^>]*>/g, ""))
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function toSingleLine(raw) {
  return toPlainText(raw).replace(/\n/g, " ");
}

/** Short summary for previews/meta: first real paragraph (skips short heading lines), ~250 chars. */
function toExcerpt(raw, maxLength = 250) {
  const lines = toPlainText(raw).split("\n");
  const first = lines.find((line) => line.length >= 80) || lines[0] || "";
  if (first.length <= maxLength) return first;
  const cut = first.slice(0, maxLength);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** Convert one line of (normalized) HTML into Portable Text spans with strong/em marks. */
function lineToSpans(line, activeMarks) {
  const spans = [];
  const tokenRe = /<(\/?)(strong|em)>|<[^>]*>/gi;
  let last = 0;
  let match;

  const pushText = (text) => {
    const clean = decodeEntities(text).replace(/[ \t]+/g, " ");
    if (!clean) return;
    spans.push({ _type: "span", _key: key(), text: clean, marks: [...activeMarks] });
  };

  while ((match = tokenRe.exec(line))) {
    pushText(line.slice(last, match.index));
    last = tokenRe.lastIndex;
    const [, closing, tag] = match;
    if (!tag) continue; // unknown tag: dropped
    const mark = tag.toLowerCase();
    if (closing) {
      const idx = activeMarks.lastIndexOf(mark);
      if (idx !== -1) activeMarks.splice(idx, 1);
    } else if (!activeMarks.includes(mark)) {
      activeMarks.push(mark);
    }
  }
  pushText(line.slice(last));

  // Trim leading/trailing whitespace of the paragraph
  if (spans.length) {
    spans[0].text = spans[0].text.trimStart();
    spans[spans.length - 1].text = spans[spans.length - 1].text.trimEnd();
  }
  return spans.filter((s) => s.text);
}

function block(style, children) {
  return { _type: "block", _key: key(), style, markDefs: [], children };
}

/** HTML-ish cell text -> Portable Text paragraphs (each line becomes a paragraph). */
function htmlToBlocks(raw) {
  const activeMarks = [];
  return normalizeHtml(raw)
    .split("\n")
    .map((line) => lineToSpans(line, activeMarks))
    .filter((spans) => spans.length)
    .map((spans) => {
      // Lines starting with "•" or "- " become bullet list items
      const bullet = /^\s*(•|-\s)\s*/;
      if (!bullet.test(spans[0].text)) {
        // Short, fully bold lines were used as section headings in the sheet
        const text = spans.map((s) => s.text).join("");
        const allBold = spans.every((s) => s.marks.includes("strong"));
        if (allBold && text.length <= 100) {
          return block("h3", [{ _type: "span", _key: key(), text: text.trim(), marks: [] }]);
        }
        return block("normal", spans);
      }
      spans[0].text = spans[0].text.replace(bullet, "");
      const items = spans.filter((s) => s.text);
      if (items.length) items[0].text = items[0].text.trimStart();
      return { ...block("normal", items), listItem: "bullet", level: 1 };
    });
}

function heading(text) {
  return block("h2", [{ _type: "span", _key: key(), text, marks: [] }]);
}

async function uploadImage(url, slug) {
  if (!url) return undefined;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (DRY_RUN) return { _type: "image", asset: { _type: "reference", _ref: "dry-run" } };
    const asset = await client.assets.upload("image", buffer, { filename: `${slug}` });
    return { _type: "image", asset: { _type: "reference", _ref: asset._id } };
  } catch (error) {
    console.warn(`  ! image not migrated for "${slug}" (${url}): ${error.message}`);
    return undefined;
  }
}

// ---------- articoli ----------

async function fetchSheetRows(tab) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${PUBLIC_GOOGLE_SHEETS_ID}/values/${tab}?key=${PUBLIC_GOOGLE_SHEETS_API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Google Sheets API error: ${res.status} ${res.statusText}`);
  const { values = [] } = await res.json();
  const [headers = [], ...rows] = values;
  const normalized = headers.map((h) => h.toLowerCase().trim());
  return rows.map((row) =>
    Object.fromEntries(normalized.map((h, i) => [h, row[i] || ""])),
  );
}

async function migrateArticoli() {
  const rows = await fetchSheetRows("articoli");

  // Same ordering as the old integration (date desc) so duplicate-title slugs match
  rows.sort((a, b) => new Date(toIsoDate(b.data)) - new Date(toIsoDate(a.data)));

  const slugCounts = new Map();
  const sections = [
    ["sottotitolo1", "testo1"],
    ["sottotitolo2", "testo2"],
    ["sottotitolo3", "testo3"],
    ["sottotitoloconclusione", "testoconclusione"],
  ];

  for (const row of rows) {
    const titolo = toSingleLine(row.titolo);
    if (!titolo) continue;

    const base = slugify(titolo);
    const count = slugCounts.get(base) || 0;
    const slug = count > 0 ? `${base}-${count}` : base;
    slugCounts.set(base, count + 1);

    // The sheet "descrizione" is actually the article's opening section
    const corpo = [...htmlToBlocks(row.descrizione)];
    for (const [subKey, textKey] of sections) {
      const subtitle = toSingleLine(row[subKey]);
      if (!subtitle || !row[textKey]) continue;
      corpo.push(heading(subtitle), ...htmlToBlocks(row[textKey]));
    }

    const immagine = await uploadImage(row.immagine, slug);

    const doc = {
      _id: `articolo-${slug}`,
      _type: "articolo",
      titolo,
      slug: { _type: "slug", current: slug },
      sottotitolo: toSingleLine(row.sottotitolo) || undefined,
      data: toIsoDate(row.data),
      descrizione: toExcerpt(row.descrizione),
      ...(immagine && { immagine: { ...immagine, alt: titolo } }),
      corpo,
    };

    if (DRY_RUN) {
      console.log(JSON.stringify({ ...doc, corpo: `${corpo.length} blocks` }, null, 2));
    } else {
      await client.createOrReplace(doc);
    }
    console.log(`✓ articolo: ${slug}`);
  }
}

// ---------- recensioni ----------

async function migrateRecensioni() {
  const seed = JSON.parse(
    readFileSync(new URL("./recensioni-seed.json", import.meta.url), "utf8"),
  );
  for (const [index, r] of seed.entries()) {
    const doc = {
      _id: `recensione-${index + 1}`,
      _type: "recensione",
      nome: r.nome,
      testo: r.recensione,
      voto: r.voto,
      ordine: index + 1,
    };
    if (!DRY_RUN) await client.createOrReplace(doc);
    console.log(`✓ recensione: ${r.nome}`);
  }
}

await migrateArticoli();
await migrateRecensioni();
console.log(DRY_RUN ? "Dry run completed." : "Migration completed.");
