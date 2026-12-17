import { destinations } from './festival/layout.js'
import { stops } from './ridge.js'
import { IslandSpawns } from './discovery.js'
import { classicManifest } from './manifest.ts'

export function classicSpawns(markers, defaultName, storage) {
    const spawns = new IslandSpawns(markers, defaultName, classicManifest.spawnHeight, storage)
    for(const [name,{p,yaw}] of Object.entries(stops)) {
        const position = p.clone()
        position.y += classicManifest.spawnHeight
        spawns.items.set(name, {name,position,rotation:yaw})
    }
    for(const [name,{x,z,yaw}] of Object.entries(destinations)) {
        const position = stops.ridge.p.clone().set(x,classicManifest.spawnHeight+.5,z)
        spawns.items.set(name,{name,position,rotation:yaw})
    }
    return spawns
}
