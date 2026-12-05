import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { alphaTab } from '@coderline/alphatab-vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Bundles the tab engine's web worker and audio worklet. Its fonts and soundfont are
    // imported as hashed assets where they're used, so it doesn't need to copy them.
    alphaTab({ assetOutputDir: false }),
  ],
})
