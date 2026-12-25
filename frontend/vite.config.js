import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { phoneApp } from './pwa/plugin.js'

// Records the deployed commit in the page, so scripts/smoke_live.py can tell
// when a deploy is live. Render and Vercel each name the commit; other builds omit it.
const commitTag = {
  name: 'commit-tag',
  transformIndexHtml() {
    const commit = process.env.RENDER_GIT_COMMIT || process.env.VERCEL_GIT_COMMIT_SHA
    return commit ? [{ tag: 'meta', attrs: { name: 'commit', content: commit }, injectTo: 'head' }] : []
  },
}

// Fetches the main font with the page instead of after the styles.
const preloadFonts = {
  name: 'preload-fonts',
  transformIndexHtml(html, { bundle }) {
    return Object.keys(bundle ?? {})
      .filter((f) => /(archivo-latin-standard-normal)-[^/]*\.woff2$/.test(f))
      .map((f) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: true }, injectTo: 'head' }))
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), commitTag, preloadFonts, phoneApp()],
  // The licences of everything in the page, linked from Privacy and terms.
  build: { license: { fileName: 'licenses.md' } },
})
