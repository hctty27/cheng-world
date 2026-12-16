import type { MapEnvironment } from './MapEnvironment.ts'
import { createMapProjection, type MapBounds } from './MapProjection.ts'

export interface MapManifest {
    readonly id: string
    readonly bounds: MapBounds
    readonly defaultSpawn: string
    readonly spawnHeight?: number
    readonly minimap: { readonly day: string, readonly night: string }
    readonly locations: readonly {
        readonly respawnName: string
        readonly offset: { readonly x: number, readonly y: number }
    }[]
}

interface SpawnTable {
    getDefault(): unknown
    getByName(name: string): unknown
}

type Resource = readonly [key: string, url: string, loader: string, ...options: unknown[]]
interface Resources {
    intro: readonly Resource[]
    world: readonly Resource[]
}

export interface MapAdapter<World, Vehicle, Game = unknown> {
    createEnvironment?(game: Game): MapEnvironment
    readonly manifest: MapManifest
    resources(compressed: boolean): Resources
    mount(world: World, vehicle: Vehicle): void
    reset(world: World): void
}

function validateManifest(manifest: MapManifest) {
    const { id, bounds, defaultSpawn, spawnHeight, locations, minimap } = manifest
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('Invalid map id ' + id)
    createMapProjection(bounds)
    if (!defaultSpawn || !minimap.day || !minimap.night)
        throw new Error('Missing spawn or minimap for ' + id)
    if (spawnHeight !== undefined && !Number.isFinite(spawnHeight))
        throw new Error('Invalid spawn height for ' + id)
    const seen = new Set<string>()
    for (const { respawnName, offset } of locations) {
        if (!respawnName || seen.has(respawnName) || !Number.isFinite(offset.x) || !Number.isFinite(offset.y))
            throw new Error('Invalid or duplicate location ' + respawnName)
        seen.add(respawnName)
    }
}

/** One map per game boot until all legacy world objects support teardown. */
export class MapManager<World, Vehicle, Adapter extends MapAdapter<World, Vehicle>> {
    private readonly registry = new Map<string, Adapter>()
    private selected?: Adapter
    private active?: { map: Adapter, world: World }
    private validated = false

    private readonly defaultId?: string

    constructor(defaultId?: string) {
        this.defaultId = defaultId
    }

    register(map: Adapter) {
        validateManifest(map.manifest)
        const { id } = map.manifest
        if (this.registry.has(id)) throw new Error('Duplicate map ' + id)
        this.registry.set(id, map)
    }

    select(id = this.defaultId): Adapter {
        if (!id) throw new Error('Missing map id')
        if (this.selected) throw new Error('Map already selected')
        const map = this.registry.get(id)
        if (!map) throw new Error('Unknown map ' + id)
        this.selected = map
        return map
    }

    resources(shared: Resources, compressed: boolean): Resources {
        if (!this.selected) throw new Error('Select a map before loading resources')
        const local = this.selected.resources(compressed)
        const keys = new Set<string>()
        const combine = (phase: keyof Resources) => {
            const batch = [...local[phase], ...shared[phase]]
            if (!batch.length) throw new Error('Empty resource batch ' + phase)
            for (const [key, url, loader] of batch) {
                if (!key || !url || !loader || keys.has(key))
                    throw new Error('Invalid or duplicate resource ' + key)
                keys.add(key)
            }
            return batch
        }
        return { intro: combine('intro'), world: combine('world') }
    }

    validateSpawns(spawns: SpawnTable) {
        if (!this.selected || this.active) throw new Error('Select a map before validating spawns')
        this.validated = false
        const { id, defaultSpawn, locations } = this.selected.manifest
        for (const name of [defaultSpawn, ...locations.map(item => item.respawnName)]) {
            if (!spawns.getByName(name)) throw new Error('Missing spawn ' + name + ' in ' + id)
        }
        if (!spawns.getDefault()) throw new Error('Unknown player spawn override in ' + id)
        this.validated = true
    }

    mount(world: World, vehicle: Vehicle) {
        if (this.active) throw new Error('Map already mounted')
        if (!this.selected || !this.validated) throw new Error('Validate map spawns before mounting')
        this.selected.mount(world, vehicle)
        this.active = { map: this.selected, world }
    }

    reset() {
        if (!this.active) throw new Error('No active map')
        this.active.map.reset(this.active.world)
    }
}
