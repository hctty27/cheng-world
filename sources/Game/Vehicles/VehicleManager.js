import { su7Ultra } from '../../data/vehicles.js'
import { rigSu7Ultra } from './rigSu7Ultra.js'

const storageKey = 'cheng-world.vehicle'

export class VehicleManager
{
    constructor(game)
    {
        this.game = game
        this.pending = new Map()
        this.current = su7Ultra
    }

    // Cache pristine templates only. Both the preview and driving reparent nodes.
    async load(vehicle)
    {
        if(this.pending.has(vehicle))
            return this.pending.get(vehicle)

        if(vehicle !== su7Ultra) throw new Error('Only the SU7 Ultra is available')
        const path = 'vehicle/xiaomi-su7-ultra.glb?cb=3'
        const promise = this.game.resourcesLoader.load([[ 'vehicle', path, 'gltf' ]]).then(({ vehicle: asset }) =>
        {
            const scene = rigSu7Ultra(asset.scene, su7Ultra.fit)
            for(const [ root, child ] of [ [ 'chassis', 'bodyPainted' ], [ 'wheelContainer', 'wheelCylinder' ] ])
            {
                const group = scene.children.find(node => node.name.startsWith(root))
                let found = false
                group?.traverse(node => { if(node.name.startsWith(child)) found = true })
                if(!found)
                    throw new Error(`Missing ${root}/${child} in ${path}`)
            }
            return scene
        })
        this.pending.set(vehicle, promise)
        try { return await promise }
        catch(error)
        {
            this.game.resourcesLoader.cache.delete(path)
            throw error
        }
        finally { this.pending.delete(vehicle) }
    }

    async initial()
    {
        const model = await this.load(su7Ultra)
        this.saveSelection()
        return model
    }

    saveSelection()
    {
        try { localStorage.setItem(storageKey, su7Ultra.id) }
        catch { /* Storage may be disabled; Ultra is still the only car. */ }
    }

    async select(vehicle, persist = true)
    {
        await this.load(vehicle)
        if(persist) this.saveSelection()
        return true
    }
}
