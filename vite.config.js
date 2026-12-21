import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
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

const yu7Parts = [ '00', '01', '02', '03' ].map(part =>
    new URL(`./local-assets/yu7/xiaomi-yu7-2025.glb.${part}`, import.meta.url)
)
const assetSources = asset => asset.parts ?? [asset.source]
const yu7Assets = [
    {
        fileName: 'vehicle/xiaomi-yu7-2025.glb',
        parts: yu7Parts,
        contentType: 'model/gltf-binary'
    },
    {
        fileName: 'vehicle/YU7-CREDITS.md',
        source: new URL('./local-assets/YU7-CREDITS.md', import.meta.url),
        contentType: 'text/plain; charset=utf-8'
    },
    {
        fileName: 'ui/map/player-yu7.svg',
        source: new URL('./local-assets/player-yu7.svg', import.meta.url),
        contentType: 'image/svg+xml'
    }
]
const roadsterAssets = [
    {
        fileName: 'vehicle/tesla-roadster-2020.glb',
        source: new URL('./local-assets/tesla-roadster-2020.glb', import.meta.url),
        contentType: 'model/gltf-binary'
    },
    {
        fileName: 'vehicle/ROADSTER-CREDITS.md',
        source: new URL('./local-assets/ROADSTER-CREDITS.md', import.meta.url),
        contentType: 'text/plain; charset=utf-8'
    }
]
const porscheAssets = [
    {
        fileName: 'vehicle/porsche-911-carrera-4s.glb',
        source: new URL('./local-assets/porsche-911-carrera-4s.glb', import.meta.url),
        contentType: 'model/gltf-binary'
    },
    {
        fileName: 'vehicle/PORSCHE-911-CREDITS.md',
        source: new URL('./local-assets/PORSCHE-911-CREDITS.md', import.meta.url),
        contentType: 'text/plain; charset=utf-8'
    }
]
const visionAssets = [
    {
        fileName: 'vehicle/xiaomi-vision-gt.glb',
        source: new URL('./local-assets/xiaomi-vision-gt.glb', import.meta.url),
        contentType: 'model/gltf-binary'
    },
    {
        fileName: 'vehicle/VISION-GT-CREDITS.md',
        source: new URL('./local-assets/VISION-GT-CREDITS.md', import.meta.url),
        contentType: 'text/plain; charset=utf-8'
    }
]
const releaseAssets = [ ...ultraAssets, ...yu7Assets, ...roadsterAssets, ...porscheAssets, ...visionAssets ]
const vehicleAssets = {
    name: 'vehicle-assets',
    generateBundle()
    {
        // Build and dev use the same credited vehicles. Missing approved
        // shards or attribution fail the build rather than shipping a partial car.
        for(const asset of releaseAssets)
        {
            const bytes = assetSources(asset).map(source => readFileSync(source))
            this.emitFile({ type: 'asset', fileName: asset.fileName, source: bytes.length === 1 ? bytes[0] : Buffer.concat(bytes) })
        }
    },
    configureServer(server)
    {
        for(const asset of releaseAssets)
        {
            const { fileName, contentType } = asset
            server.middlewares.use(`/${fileName}`, (req, res, next) =>
            {
                if(!['GET', 'HEAD'].includes(req.method) || (req.url !== '/' && !/^\/\?cb=\d+$/.test(req.url)))
                    return next()
                const sources = assetSources(asset)
                if(!sources.every(source => existsSync(source)))
                {
                    res.statusCode = 404
                    res.end('Vehicle asset unavailable')
                    return
                }
                res.setHeader('Content-Type', contentType)
                if(req.method === 'HEAD')
                {
                    res.end()
                    return
                }
                const stream = Readable.from((async function*()
                {
                    for(const source of sources)
                        yield* createReadStream(source)
                })())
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
        vehicleAssets,
        vue(),
        wasm(),
        restart({ restart: [ '../static/**', ] }), // Restart server on static file change
        nodePolyfills(),
        // basicSsl()
    ]
}
