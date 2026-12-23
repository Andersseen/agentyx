import analog from "@analogjs/platform";
import { doqPrerenderRoutes } from "@doqs/analog/config";
import { doqDeterministicMarkdown } from "@doqs/analog/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { doqPaths } from "./src/doq.paths";

// https://analogjs.org/docs/features/deployment/providers
export default defineConfig(() => ({
  build: { target: ["es2022"] },
  resolve: { mainFields: ["module"] },
  plugins: [
    analog({
      // Documentation pages are Markdown, so they must be rendered at build time.
      ssr: true,
      static: true,
      content: { highlighter: "prism" },
      prerender: {
        // A top-level 404.html makes Cloudflare Pages answer unknown paths with a real 404 instead
        // of the home page shell, so every real route must be listed here.
        routes: async () => [
          "/",
          "/packs",
          "/providers",
          "/404.html",
          ...doqPrerenderRoutes(doqPaths),
        ],
      },
      include: ["/src/**/*.ts"],
      nitro: {
        // Fully prerendered static output; Cloudflare Pages serves it without a worker.
        // See https://nitro.unjs.io/deploy/providers/static
        preset: "static",
      },
    }),
    // Analog renders Markdown concurrently while heading ids come from a shared slugger, so an
    // asynchronous highlighter can swap duplicate-heading suffixes between builds. Rendering one
    // file at a time keeps the output deterministic.
    doqDeterministicMarkdown(),
    tailwindcss(),
  ],
}));
