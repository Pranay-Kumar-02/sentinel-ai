import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Records the deployed commit in the page, so scripts/smoke_live.py can tell
// when a deploy is live. Render sets RENDER_GIT_COMMIT; other builds omit it.
const commitTag = {
  name: 'commit-tag',
  transformIndexHtml() {
    const commit = process.env.RENDER_GIT_COMMIT
    return commit ? [{ tag: 'meta', attrs: { name: 'commit', content: commit }, injectTo: 'head' }] : []
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), commitTag],
})
