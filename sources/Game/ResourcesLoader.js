import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import * as THREE from 'three/webgpu'
import { releaseAssets } from '../engine/resources/releaseAssets.js'

export class ResourcesLoader
{
    constructor(game)
    {
        this.game = game
        this.pending = new Map()
        this.disposed = false
        this.loaders = new Map()
        this.cache = new Map()
    }

    getLoader(_type)
    {
        if(this.loaders.has(_type))
            return this.loaders.get(_type)

        let loader = null
        
        if(_type === 'texture')
        {
            loader = new THREE.TextureLoader()
        }
        else if(_type === 'textureKtx')
        {
            loader = new KTX2Loader()
            loader.setTranscoderPath('./basis/')
            loader.detectSupport(this.game.rendering.renderer)
        }
        else if(_type === 'draco')
        {
            loader = new DRACOLoader()
            loader.setDecoderPath('./draco/')
            loader.preload()
        }
        else if(_type === 'gltf')
        {
            const dracoLoader = this.getLoader('draco')

            const ktx2Loader = this.getLoader('textureKtx')
            
            loader = new GLTFLoader()
            loader.setDRACOLoader(dracoLoader)
            loader.setKTX2Loader(ktx2Loader)
        }

        this.loaders.set(_type, loader)

        return loader
    }

    async getResource([, url, type, configure])
    {
        if(this.disposed) throw new Error('Resource loader disposed')
        if(this.cache.has(url)) return this.cache.get(url)
        if(this.pending.has(url)) return this.pending.get(url)

        const loader = this.getLoader(type)
        if(!loader) throw new Error('Unknown resource type ' + type)
        const request = loader.loadAsync(url).then(resource =>
        {
            try
            {
                if(this.disposed) throw new Error('Resource loader disposed')
                configure?.(resource)
                this.cache.set(url, resource)
                return resource
            }
            catch(error)
            {
                releaseAssets([resource])
                throw error
            }
        }).finally(() => this.pending.delete(url))
        this.pending.set(url, request)
        return request
    }

    async load(files, progress = null)
    {
        let remaining = files.length
        const entries = await Promise.all(files.map(async file =>
        {
            const resource = await this.getResource(file)
            remaining--
            progress?.(remaining, files.length)
            return [file[0], resource]
        }))
        return Object.fromEntries(entries)
    }

    dispose()
    {
        if(this.disposed) return
        this.disposed = true
        releaseAssets(this.cache.values())
        this.cache.clear()
        for(const loader of this.loaders.values()) loader?.dispose?.()
        this.loaders.clear()
    }
}
