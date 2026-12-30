import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import adonisjs from '@adonisjs/vite/client'
import inertia from '@adonisjs/inertia/vite'

export default defineConfig({
  plugins: [
    react(),
    inertia({ ssr: { enabled: false, entrypoint: 'inertia/ssr.tsx' } }),
    adonisjs({ entrypoints: ['inertia/app.tsx'], reload: ['resources/views/**/*.edge'] }),
  ],

  /**
   * Define aliases for importing modules from
   * your frontend code
   */
  resolve: {
    alias: {
      '~/': `${import.meta.dirname}/inertia/`,
      '@generated': `${import.meta.dirname}/.adonisjs/client/`,
    },
  },

  server: {
    // Dev only: transform the app and every page at startup, so the module graph behind the
    // layout's modulepreload tags (start/view.ts) is complete on the first page load.
    warmup: {
      clientFiles: ['./inertia/app.tsx', './inertia/pages/**/*.tsx'],
    },
    watch: {
      ignored: ['**/storage/**', '**/tmp/**'],
    },
  },
})
