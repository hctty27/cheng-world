import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
    root: 'sources/admin',
    base: '/admin/',
    publicDir: false,
    plugins: [vue()],
    build: { outDir: '../../dist-admin', emptyOutDir: true },
    server: { proxy: { '/api': 'http://127.0.0.1:8080' } }
})
