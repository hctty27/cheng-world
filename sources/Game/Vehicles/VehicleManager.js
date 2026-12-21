import { su7Ultra, yu7, su7Pro, defaultVehicle, vehicles } from '../../data/vehicles.js'
import { rigSu7Ultra } from './rigSu7Ultra.js'
import { rigYu7 } from './rigYu7.js'
import { rigSu7Pro } from './rigSu7Pro.js'

const blueprints = new Map([
    [su7Ultra, { path: 'vehicle/xiaomi-su7-ultra.glb?cb=3', rig: rigSu7Ultra }],
    [yu7, { path: 'vehicle/xiaomi-yu7-2025.glb?cb=2', rig: rigYu7 }],
    [su7Pro, { path: 'vehicle/xiaomi-su7-pro-wing.glb?cb=3', rim: 'vehicle/su7-pro-reference-rim.glb', rig: rigSu7Pro }]
])

const storageKey = 'cheng-world.vehicle'

export class VehicleManager
{
    constructor(game, catalog = vehicles)
    {
        this.game = game
        this.pending = new Map()
        this.templates = new Map()
        this.catalog = catalog
        this.request = 0
        this.defaultVehicle = catalog.includes(defaultVehicle) ? defaultVehicle : catalog[0]
        this.current = this.defaultVehicle
        try
        {
            const saved = localStorage.getItem(storageKey)
            this.current = catalog.find(vehicle => vehicle.id === saved) ?? this.defaultVehicle
        }
        catch { /* Ignore disabled or legacy storage. */ }
    }

    // Cache pristine templates only. Both the preview and driving reparent nodes.
    async load(vehicle)
    {
        if(this.templates.has(vehicle))
            return this.templates.get(vehicle)
        if(this.pending.has(vehicle))
            return this.pending.get(vehicle)

        const spec = blueprints.get(vehicle)
        if(!spec || !this.catalog.includes(vehicle)) throw new Error('Vehicle not available in this build')
        const { path, rim, rig } = spec
        const resources = [[ 'vehicle', path, 'gltf' ]]
        if(rim) resources.push([ 'referenceRim', rim, 'gltf' ])
        const promise = this.game.resourcesLoader.load(resources).then(({ vehicle: asset, referenceRim }) =>
        {
            const scene = rig(asset.scene, vehicle.fit, referenceRim?.scene)
            for(const [ root, child ] of [ [ 'chassis', 'bodyPainted' ], [ 'wheelContainer', 'wheelCylinder' ] ])
            {
                const group = scene.children.find(node => node.name.startsWith(root))
                let found = false
                group?.traverse(node => { if(node.name.startsWith(child)) found = true })
                if(!found)
                    throw new Error(`Missing ${root}/${child} in ${path}`)
            }
            this.templates.set(vehicle, scene)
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
        const candidates = [...new Set([this.current, this.defaultVehicle, su7Ultra])]
            .filter(vehicle => this.catalog.includes(vehicle))
        let failure
        for(const vehicle of candidates)
        {
            try
            {
                const model = await this.load(vehicle)
                this.current = vehicle
                // A default or temporary fallback is not a player choice.
                return model
            }
            catch(error)
            {
                failure ??= error
                console.warn(`Could not load ${vehicle.id}`, error)
            }
        }
        throw failure ?? new Error('No vehicle available')
    }

    saveSelection()
    {
        try { localStorage.setItem(storageKey, this.current.id) }
        catch { /* Storage may be disabled; keep the session selection. */ }
    }

    async select(vehicle, persist = true)
    {
        const request = ++this.request
        // A garage preview has already validated and rigged this template.
        // Commit on the same turn without another resource/rigging step.
        const model = this.templates.get(vehicle) ?? await this.load(vehicle)
        if(request !== this.request) return false
        if(vehicle !== this.current)
        {
            this.game.visualVehicle.replace(model.clone(), vehicle)
            this.game.physicalVehicle.fitVehicle(vehicle.fit)
            this.current = vehicle
            this.game.view?.driving?.refreshVehicle()
        }
        if(persist) this.saveSelection()
        return true
    }
}
