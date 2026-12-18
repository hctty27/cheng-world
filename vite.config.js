import { createReadStream, existsSync } from 'node:fs'
import vue from '@vitejs/plugin-vue'
import { renderProfile } from './scripts/profile.js'
import 'dotenv/config'
import restart from 'vite-plugin-restart'
import wasm from 'vite-plugin-wasm'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

const ultraModel = new URL('./local-assets/xiaomi-su7-ultra.glb', import.meta.url)
const localUltraVehicle = {
    name: 'local-ultra-vehicle',
    apply: 'serve',
    configureServer(server)
    {
        if(server.config.env.VITE_LOCAL_SU7_ULTRA !== '1')
            return
        server.middlewares.use('/vehicle/xiaomi-su7-ultra.glb', (req, res, next) =>
        {
            if(req.method !== 'GET' || (req.url !== '/' && !/^\/\?cb=\d+$/.test(req.url)) || !existsSync(ultraModel))
                return next()
            const stream = createReadStream(ultraModel)
            stream.on('error', next)
            res.setHeader('Content-Type', 'model/gltf-binary')
            stream.pipe(res)
        })
    }
}

export default {
    root: 'sources/', // Sources files (typically where index.html is)
    envDir: '../',  // Directory where the env file is located
    publicDir: '../static/', // Path from "root" to static assets (files that are served as they are)
    base: './', // Public path (what's after the domain)
    server:
    {
        // https: true,
        host: true, // Open to local network and display URL
        open: true // Open in browser
    },
    build:
    {
        outDir: '../dist', // Output in the dist/ folder
        emptyOutDir: true, // Empty the folder first
        sourcemap: false // Add sourcemap
    },
    plugins:
    [
        { name: 'profile', transformIndexHtml: { order: 'pre', handler: renderProfile } },
        localUltraVehicle,
        vue(),
        wasm(),
        restart({ restart: [ '../static/**', ] }), // Restart server on static file change
        nodePolyfills(),
        // basicSsl()
    ]
}
