import { build } from 'vite'
await build({ build: { outDir: 'dist/day', rollupOptions: { input: 'day.html' } } })
