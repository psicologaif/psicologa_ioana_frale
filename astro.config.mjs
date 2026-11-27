import { defineConfig } from "astro/config";
import { loadEnv } from "vite";
import tailwind from "@astrojs/tailwind";
import netlify from "@astrojs/netlify";
import react from "@astrojs/react";
import sanity from "@sanity/astro";

const { PUBLIC_SANITY_PROJECT_ID, PUBLIC_SANITY_DATASET } = loadEnv(
  process.env.NODE_ENV ?? "development",
  process.cwd(),
  "",
);

export default defineConfig({
  site: "https://psicologaioanafrale.netlify.app",
  integrations: [
    tailwind(),
    sanity({
      projectId: PUBLIC_SANITY_PROJECT_ID,
      dataset: PUBLIC_SANITY_DATASET || "production",
      apiVersion: "2025-01-01",
      // Pages are prerendered: Sanity is queried only at build time
      useCdn: false,
      studioBasePath: "/studio",
    }),
    react(),
  ],
  output: "server",
  // Images are downloaded and optimized at build time, served from our own domain
  adapter: netlify({ imageCDN: false, devFeatures: false }),
  image: {
    domains: ["cdn.sanity.io"],
  },
  build: {
    inlineStylesheets: "auto",
  },
});
