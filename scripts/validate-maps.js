import { resolve, sep } from 'node:path'
import { MapManager } from '../sources/world/map/MapManager.ts'
import { sharedResources } from '../sources/Game/sharedResources.js'
import { classicManifest } from '../sources/maps/classic/manifest.ts'
import { classicResources } from '../sources/maps/classic/resources.js'
import { buildRoad, checkpoints, spawn } from '../sources/maps/test-track/layout.js'
import { checkAsset } from './asset-format.js'

const root = resolve('static')
const maps = new MapManager('classic')
maps.register({ manifest: classicManifest, resources: classicResources })
maps.select()
const problems = []
for (const compressed of [false, true]) {
    const { intro, world } = maps.resources(sharedResources(compressed), compressed)
    const files = new Set(Object.values(classicManifest.minimap))
    for (const [key, url, loader] of [...intro, ...world]) {
        const file = url.split('?')[0]
        const extension = { texture: '.png', textureKtx: '.ktx', gltf: '.glb' }[loader]
        if (!extension || !file.endsWith(extension)) problems.push(key + ': incompatible loader for ' + file)
        files.add(file)
    }
    let bytes = 0
    for (const file of files) {
        const path = resolve(root, file)
        try {
            if (!path.startsWith(root + sep)) throw new Error('Outside static: ' + file)
            bytes += await checkAsset(path)
        } catch (error) { problems.push(error.message) }
    }
    console.log('classic', compressed ? 'compressed' : 'original', files.size, 'files', bytes, 'bytes')
}
const road = buildRoad()
const ids = new Set()
for (const point of checkpoints) {
    const { position, yaw } = spawn(road, point)
    if (!point.id || ids.has(point.id) || ![position.x, position.y, position.z, yaw].every(Number.isFinite))
        problems.push('Invalid checkpoint: ' + point.id)
    ids.add(point.id)
}
if (!ids.size) problems.push('No test-track checkpoints')
console.log('test-track', ids.size, 'checkpoints')
if (problems.length) {
    console.error([...new Set(problems)].join('\n'))
    process.exitCode = 1
}
