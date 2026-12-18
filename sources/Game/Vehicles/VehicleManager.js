import { classic, su7, su7Ultra, vehicles } from '../../data/vehicles.js'
import { rigSu7Ultra } from './rigSu7Ultra.js'

const storageKey = 'cheng-world.vehicle'

export class VehicleManager
{
    constructor(game, compressed)
    {
        this.game = game
        this.suffix = compressed ? '-compressed' : ''
        this.pending = new Map()
        this.request = 0
        this.current = su7
        try
        {
            const saved = localStorage.getItem(storageKey)
            this.current = vehicles.find(vehicle => vehicle.id === saved) ?? su7
        }
        catch { /* Private browsing can disable storage. */ }
    }

    // Cache pristine templates only. Both the preview and driving reparent nodes.
    async load(vehicle)
    {
        if(this.pending.has(vehicle))
            return this.pending.get(vehicle)

        const revision = vehicle === su7 ? 5 : 3
        const suffix = vehicle === su7Ultra ? '' : this.suffix
        const path = `vehicle/${vehicle.id}${suffix}.glb?cb=${revision}`
        const promise = this.game.resourcesLoader.load([[ 'vehicle', path, 'gltf' ]]).then(({ vehicle: asset }) =>
        {
            const scene = vehicle === su7Ultra ? rigSu7Ultra(asset.scene, su7Ultra.fit) : asset.scene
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
        try { return await this.load(this.current) }
        catch(error)
        {
            if(this.current === classic)
                throw error
            if(this.current === su7Ultra)
            {
                console.warn('SU7 Ultra unavailable, trying SU7 Pro', error)
                this.current = su7
                return this.initial()
            }
            console.warn('Vehicle unavailable, using original car', error)
            this.current = classic
            return this.load(classic)
        }
    }

    async select(vehicle, persist = true)
    {
        const request = ++this.request
        const template = await this.load(vehicle)
        if(request !== this.request)
            return false

        if(vehicle !== this.current)
        {
            this.game.visualVehicle.replace(template.clone(), vehicle)
            this.game.physicalVehicle.fitVehicle(vehicle.fit)
            this.current = vehicle
        }
        if(persist)
        {
            try { localStorage.setItem(storageKey, vehicle.id) }
            catch { /* Keep the selection for this session. */ }
        }
        return true
    }
}
