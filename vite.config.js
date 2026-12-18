import { createReadStream, existsSync, readFileSync } from 'node:fs'
import vue from '@vitejs/plugin-vue'
import { renderProfile } from './scripts/profile.js'
import 'dotenv/config'
import restart from 'vite-plugin-restart'
import wasm from 'vite-plugin-wasm'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

const ultraAssets = [
    {
        fileName: 'vehicle/xiaomi-su7-ultra.glb',
        source: new URL('./local-assets/xiaomi-su7-ultra.glb', import.meta.url),
        contentType: 'model/gltf-binary'
    },
    {
        fileName: 'vehicle/SU7-ULTRA-CREDITS.md',
        source: new URL('./local-assets/SU7-ULTRA-CREDITS.md', import.meta.url),
        contentType: 'text/plain; charset=utf-8'
    }
]

const ultraVehicleAssets = {
    name: 'su7-ultra-assets',
    generateBundle()
    {
        // Keep the credited source at one path and fail the release if either
        // the only driveable vehicle or its attribution is missing.
        for(const { fileName, source } of ultraAssets)
            this.emitFile({ type: 'asset', fileName, source: readFileSync(source) })
    },
    configureServer(server)
    {
        for(const { fileName, source, contentType } of ultraAssets)
        {
            server.middlewares.use(`/${fileName}`, (req, res, next) =>
            {
                if(!['GET', 'HEAD'].includes(req.method) || (req.url !== '/' && !/^\/\?cb=\d+$/.test(req.url)))
                    return next()
                if(!existsSync(source))
                {
                    res.statusCode = 404
                    res.end('SU7 Ultra asset unavailable')
                    return
                }
                res.setHeader('Content-Type', contentType)
                if(req.method === 'HEAD')
                {
                    res.end()
                    return
                }
                const stream = createReadStream(source)
                stream.on('error', next)
                stream.pipe(res)
            })
        }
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
        ultraVehicleAssets,
        vue(),
        wasm(),
        restart({ restart: [ '../static/**', ] }), // Restart server on static file change
        nodePolyfills(),
        // basicSsl()
    ]
}
