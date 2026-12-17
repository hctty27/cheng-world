import { destinations } from './festival/layout.js'
import { stops } from './ridge.js'
import { Respawns } from '../../Game/Respawns.js'
import { classicManifest } from './manifest.ts'

export function classicSpawns(markers, defaultName) {
    const spawns = new Respawns(markers, defaultName, classicManifest.spawnHeight)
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
