import type { APIRoute, GetStaticPaths } from "astro";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import satori from "satori";
import sharp from "sharp";
import { fetchArticoli, urlFor, type Articolo } from "../../lib/sanity";

/**
 * Instagram story image (1080x1920) for each article, generated at build time.
 * Served at /storie/<slug>.jpg
 */
export const prerender = true;

const WIDTH = 1080;
const HEIGHT = 1920;

const colors = {
  primary: "#8BA888",
  secondary: "#FAF6F1",
  accent: "#C4937A",
  text: "#2D2D2D",
};

export const getStaticPaths = (async () => {
  const articoli = await fetchArticoli();
  return articoli.map((articolo) => ({
    params: { slug: articolo.slug },
    props: { articolo },
  }));
}) satisfies GetStaticPaths;

const require = createRequire(import.meta.url);
const fontFile = (pkg: string, file: string) =>
  readFile(require.resolve(`@fontsource/${pkg}/files/${file}`));

let fontsPromise: ReturnType<typeof loadFonts> | undefined;
async function loadFonts() {
  const [playfair, inter, interSemibold] = await Promise.all([
    fontFile("playfair-display", "playfair-display-latin-700-normal.woff"),
    fontFile("inter", "inter-latin-400-normal.woff"),
    fontFile("inter", "inter-latin-600-normal.woff"),
  ]);
  return [
    { name: "Playfair Display", data: playfair, weight: 700 as const, style: "normal" as const },
    { name: "Inter", data: inter, weight: 400 as const, style: "normal" as const },
    { name: "Inter", data: interSemibold, weight: 600 as const, style: "normal" as const },
  ];
}

/** Minimal element factory for satori (no JSX in .ts endpoints). */
type Node = { type: string; props: Record<string, unknown> };
function h(type: string, style: Record<string, unknown>, children?: unknown, extra = {}): Node {
  return { type, props: { style, children, ...extra } };
}

async function coverDataUri(articolo: Articolo): Promise<string | undefined> {
  if (!articolo.immagine) return undefined;
  const url = urlFor(articolo.immagine).width(960).height(720).fit("crop").format("jpg").url();
  const res = await fetch(url);
  if (!res.ok) return undefined;
  const buffer = Buffer.from(await res.arrayBuffer());
  return `data:image/jpeg;base64,${buffer.toString("base64")}`;
}

function titleFontSize(title: string): number {
  if (title.length > 90) return 58;
  if (title.length > 60) return 66;
  return 76;
}

export const GET: APIRoute = async ({ props }) => {
  const { articolo } = props as { articolo: Articolo };
  fontsPromise ??= loadFonts();
  const [fonts, cover] = await Promise.all([fontsPromise, coverDataUri(articolo)]);

  const tree = h(
    "div",
    {
      width: WIDTH,
      height: HEIGHT,
      display: "flex",
      flexDirection: "column",
      backgroundColor: colors.secondary,
      boxSizing: "border-box",
      // Keep content out of the areas covered by the Instagram story UI
      padding: "200px 60px 280px",
      fontFamily: "Inter",
      color: colors.text,
    },
    [
      cover
        ? h("img", { width: 960, height: 720, borderRadius: 40, objectFit: "cover" }, undefined, {
            src: cover,
            width: 960,
            height: 720,
          })
        : h("div", { width: 960, height: 720, borderRadius: 40, backgroundColor: colors.primary }),
      h(
        "div",
        { display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, overflow: "hidden", paddingTop: 56 },
        [
          h(
            "div",
            {
              fontSize: 30,
              fontWeight: 600,
              letterSpacing: 4,
              color: colors.accent,
              textTransform: "uppercase",
              marginBottom: 24,
            },
            "Dal blog",
          ),
          h(
            "div",
            {
              fontFamily: "Playfair Display",
              fontWeight: 700,
              fontSize: titleFontSize(articolo.titolo),
              lineHeight: 1.15,
              color: colors.text,
              display: "block",
              lineClamp: 5,
            },
            articolo.titolo,
          ),
        ],
      ),
      h(
        "div",
        {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: `2px solid ${colors.primary}`,
          paddingTop: 40,
        },
        [
          h("div", { display: "flex", flexDirection: "column" }, [
            h(
              "div",
              { fontFamily: "Playfair Display", fontWeight: 700, fontSize: 40, color: colors.primary },
              "Dott.ssa Ioana Frale",
            ),
            h("div", { fontSize: 28, color: colors.text, opacity: 0.7, marginTop: 6 }, "Psicologa Psicoterapeuta"),
          ]),
          h(
            "div",
            {
              backgroundColor: colors.accent,
              color: "white",
              fontSize: 30,
              fontWeight: 600,
              padding: "20px 36px",
              borderRadius: 999,
            },
            "Leggi l'articolo",
          ),
        ],
      ),
    ],
  );

  const svg = await satori(tree as never, { width: WIDTH, height: HEIGHT, fonts });
  const jpg = await sharp(Buffer.from(svg)).jpeg({ quality: 85, mozjpeg: true }).toBuffer();

  return new Response(new Uint8Array(jpg), {
    headers: { "Content-Type": "image/jpeg" },
  });
};
