import { defineConfig } from "vite";

/**
 * Config for the quiz scripts run with vite-node. The app's vite.config.ts `define`s
 * process.env.AEM_* as "" for the browser bundle, and vite-node would apply that to scripts,
 * hiding the real environment (for example AEM_BASE_URL for `quiz:aem`).
 */
export default defineConfig({});
