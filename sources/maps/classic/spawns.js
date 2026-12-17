import { stops } from './ridge.js'
import { Object3D } from 'three/webgpu'
import { Respawns } from '../../Game/Respawns.js'
import { classicManifest } from './manifest.ts'
import { pierSpawn } from './pier.js'

export function classicSpawns(markers, defaultName) {
    const pier = new Object3D()
    pier.name = 'respawnPier'
    pier.position.set(pierSpawn.x, 0, pierSpawn.z)
    pier.rotation.y = pierSpawn.rotation
    const spawns = new Respawns([...markers, pier], defaultName, classicManifest.spawnHeight)
    for(const [name,{p,yaw}] of Object.entries(stops)) {
        const position = p.clone()
        position.y += classicManifest.spawnHeight
        spawns.items.set(name, {name,position,rotation:yaw})
    }
    return spawns
}
