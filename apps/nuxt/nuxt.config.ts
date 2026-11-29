export default defineNuxtConfig({
  compatibilityDate: "2026-01-01",
  devtools: { enabled: false },
  css: ["@bridal-demo/ui/styles.css"],
  runtimeConfig: {
    apiServerBase: process.env.API_SERVER_BASE || "http://localhost:4100",
    public: {
      apiBase: process.env.BRIDAL_PUBLIC === "1" ? "/bridal/api" : "http://localhost:4100",
      publicDemo: process.env.BRIDAL_PUBLIC === "1"
    }
  },
  app: { baseURL: process.env.BRIDAL_PUBLIC === "1" ? "/bridal/nuxt/" : "/", head: {
    title: "Petal & Thread | Your day, your way",
    htmlAttrs: { lang: "en" },
    link: [{ rel: "icon", type: "image/svg+xml", href: process.env.BRIDAL_PUBLIC === "1" ? "/bridal/nuxt/favicon.svg" : "/favicon.svg" }],
    meta: [{ name: "description", content: "Find your own kind of forever. Original quick-ship bridal styles in inclusive sizes." }]
  } }
});
