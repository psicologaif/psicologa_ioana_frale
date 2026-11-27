import { sanityClient } from "sanity:client";
import { createImageUrlBuilder } from "@sanity/image-url";
import type { PortableTextBlock } from "@portabletext/types";

export interface SanityImage {
  url: string;
  width: number;
  height: number;
  alt?: string;
  asset: { _ref: string };
  crop?: unknown;
  hotspot?: unknown;
}

export interface Articolo {
  titolo: string;
  slug: string;
  sottotitolo?: string;
  data: string;
  descrizione: string;
  immagine?: SanityImage;
  corpo?: PortableTextBlock[];
}

export interface Recensione {
  nome: string;
  testo: string;
  voto: number;
}

const imageProjection = `{
  asset, crop, hotspot, alt,
  "url": asset->url,
  "width": asset->metadata.dimensions.width,
  "height": asset->metadata.dimensions.height
}`;

const articoloProjection = `{
  titolo,
  "slug": slug.current,
  sottotitolo,
  data,
  descrizione,
  "immagine": immagine${imageProjection},
  corpo
}`;

const builder = createImageUrlBuilder(sanityClient);

/** Build a Sanity CDN URL for an image (e.g. for Open Graph meta tags). */
export function urlFor(image: SanityImage) {
  return builder.image(image);
}

export async function fetchArticoli(): Promise<Articolo[]> {
  return sanityClient.fetch(
    `*[_type == "articolo" && defined(slug.current)] | order(data desc) ${articoloProjection}`,
  );
}

export async function fetchRecensioni(): Promise<Recensione[]> {
  return sanityClient.fetch(
    `*[_type == "recensione"] | order(ordine asc) { nome, testo, voto }`,
  );
}

/**
 * Format an ISO date (YYYY-MM-DD) to Italian locale (e.g. "15 gennaio 2024").
 */
export function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString("it-IT", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
