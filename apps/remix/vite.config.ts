import { vitePlugin as remix } from "@remix-run/dev";
import { defineConfig } from "vite";

const publicDemo = process.env.BRIDAL_PUBLIC === "1";
export default defineConfig({
  base: publicDemo ? "/bridal/remix/" : "/",
  plugins: [remix({ basename: publicDemo ? "/bridal/remix" : "/" })],
  server: { strictPort: true }
});
