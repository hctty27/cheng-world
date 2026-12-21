import { su7Ultra, yu7, teslaRoadster, porsche911, visionGt, vehicles } from '../../data/vehicles.js'
import { rigSu7Ultra } from './rigSu7Ultra.js'
import { rigYu7 } from './rigYu7.js'
import { rigRoadster } from './rigRoadster.js'
import { rigPorsche911 } from './rigPorsche911.js'
import { rigVisionGt } from './rigVisionGt.js'

const blueprints = new Map([
    [su7Ultra, { path: 'vehicle/xiaomi-su7-ultra.glb?cb=3', rig: rigSu7Ultra }],
    [yu7, { path: 'vehicle/xiaomi-yu7-2025.glb?cb=2', rig: rigYu7 }],
    [teslaRoadster, { path: 'vehicle/tesla-roadster-2020.glb?cb=1', rig: rigRoadster }],
    [porsche911, { path: 'vehicle/porsche-911-carrera-4s.glb?cb=1', rig: rigPorsche911 }],
    [visionGt, { path: 'vehicle/xiaomi-vision-gt.glb?cb=1', rig: rigVisionGt }]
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
        this.current = su7Ultra
        try
        {
            const saved = localStorage.getItem(storageKey)
            this.current = catalog.find(vehicle => vehicle.id === saved) ?? su7Ultra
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
        const { path, rig } = spec
        const promise = this.game.resourcesLoader.load([[ 'vehicle', path, 'gltf' ]]).then(({ vehicle: asset }) =>
        {
            const scene = rig(asset.scene, vehicle.fit)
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
        let model
        try { model = await this.load(this.current) }
        catch(error)
        {
            if(this.current === su7Ultra) throw error
            console.warn('Saved vehicle unavailable; using SU7 Ultra', error)
            this.current = su7Ultra
            model = await this.load(this.current)
        }
        this.saveSelection()
        return model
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
