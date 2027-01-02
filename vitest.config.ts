import { defineConfig } from 'vitest/config'

// Without the app's Vite plugins: these tests run the game's logic in Node, with no page and no sound
export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    unstubGlobals: true,
  },
})
