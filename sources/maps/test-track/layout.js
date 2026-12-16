import { SplineRoad } from '../../world/roads/SplineRoad.js'
import { HeightGrid } from '../../world/terrain/HeightGrid.ts'
import { dryEnvironment } from '../../world/map/MapEnvironment.ts'

export const tileSize = 64
export const checkpoints = [
    { id: 'ramp', name: '上坡直道', x: -108, z: 0, yaw: 0, level: 10 },
    { id: 'bridge', name: '跨线桥', x: -12, z: 0, yaw: 0, level: 10 },
    { id: 'underpass', name: '桥下通道', x: 0, z: -46, yaw: -Math.PI / 2, level: 2 },
    { id: 'bend', name: '高速弯道', x: 102, z: 0, yaw: 0, level: 2 }
]

export function buildRoad() {
    return new SplineRoad([
        [0,8,0], [24,8,0], [72,2,0], [92,0,0], [117,0,0],
        [150,0,-24], [158,0,-72], [145,0,-110], [110,0,-128],
        [48,0,-128], [11,0,-106], [0,0,-72], [0,0,-32],
        [0,0,0], [0,0,32], [0,0,72], [-11,0,106], [-48,0,128],
        [-110,0,128], [-145,0,110], [-158,0,72], [-150,0,24],
        [-117,0,0], [-92,0,0], [-72,2,0], [-24,8,0]
    ], 12)
}

// Outside the circuit the terrain rises. Shared 16-unit edge samples keep LOD seams closed.
export function terrainTile(i, j, detail) {
    const x = i * tileSize, z = j * tileSize
    function elevation(u, v) {
        const rise = Math.max(0, Math.abs(u) - 175, Math.abs(v) - 148)
        return -0.25 + Math.min(48, rise * 0.45) * (0.8 + 0.2 * Math.cos(u / 19) + 0.2 * Math.sin(v / 22))
    }
    const base = new HeightGrid(x, z, tileSize, 4, elevation)
    if (detail === 'far') return base
    return new HeightGrid(x, z, tileSize, 16, (u, v) =>
        u === x || v === z || u === x + tileSize || v === z + tileSize ? base.sample(u, v) : elevation(u, v))
}

export function spawn(road, point) {
    const { x, z, yaw, level } = point
    const y = road.heightAt({ x, z, y: level })
    if (y === undefined) throw new Error('Checkpoint outside road: ' + point.id)
    return { position: { x, y: y + 1.35, z }, yaw }
}

export function trackEnvironment(road, stream) {
    return dryEnvironment({
        resetBelow: -12,
        groundHeight: p => road.heightAt(p) ?? stream.at(p.x, p.z)?.grid.sample(p.x, p.z) ?? 0
    })
}

export function bindStatic(game, mesh) {
    const { RAPIER, physics } = game
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    try {
        const collider = RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices)
            .setCollisionGroups(physics.categories.floor).setFriction(0.2)
        physics.world.createCollider(collider, body)
    } catch (error) {
        physics.world.removeRigidBody(body)
        throw error
    }
    return () => physics.world.removeRigidBody(body)
}
