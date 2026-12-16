import { junction, makeRoute, plans } from './routes.ts'
import { entrance } from './town.ts'
import { SplineRoad } from '../../world/roads/SplineRoad.js'
import type { MapManifest } from '../../world/map/MapManager.ts'

// +X east, +Z south. Distances use the existing vehicle's world units.
const knots = [
    [-132, 4, 114],
    [-92, 4, 114],
    [-78, 4, 114],
    [-55, 4, 114],
    [-43, 4, 114],
    [0, 9, 114],
    [40, 11, 114],
    [80, 11, 114],
    [133, 11, 114],
    [170, 9, 114],
    [201, 7, 102],
    [217, 7, 70],
    [205, 9, 40],
    [175, 12, 12],
    [177, 16, -24],
    [209, 20, -62],
    [194, 23, -98],
    [141, 25, -109],
    [106, 29, -86],
    [87, 32, -42],
    [54, 36, -31],
    [32, 39, -57],
    [50, 42, -95],
    [27, 45, -124],
    [-30, 46, -119],
    [-65, 44, -86],
    [-43, 40, -50],
    [-57, 37, -22],
    [-97, 33, -17],
    [-130, 30, -50],
    [-129, 27, -91],
    [-159, 23, -110],
    [-200, 19, -93],
    [-213, 15, -51],
    [-188, 12, -16],
    [-153, 10, 9],
    [-151, 8, 35],
    [-190, 6, 63],
    [-186, 5, 94],
    [-156, 4, 114],
    [-143, 4, 114]
]

export const places = [
    { id: 'quay', name: '帆影镇', note: '前方路口 · 左转进镇，右转去码头', knot: 0 },
    { id: 'bridge', name: '潮汐大桥', note: '跨海长桥 · 迎着海风加速', knot: 6 },
    { id: 'light', name: '白帆岬', note: '灯塔海角 · 入弯前松开油门', knot: 11 },
    { id: 'summit', name: '听风岭', note: '风车山脊 · 连续弯道与观海高点', knot: 23 },
    { id: 'grove', name: '松溪谷', note: '林间下坡 · 穿过松林回到小镇', knot: 33 }
]

export const manifest: MapManifest = {
    id: 'cape-bay',
    defaultSpawn: places[0].id,
    bounds: { centerX: 0, centerZ: 0, width: 560, depth: 400 },
    locations: places.map((p) => ({ respawnName: p.id, offset: { x: 0, y: 0 } })),
    minimap: { day: 'canvas', night: 'canvas' }
}

export function buildRoad() {
    // Flat tangents on both sides of each intersection prevent a step at the seam.
    const ring = new SplineRoad(knots, 11, 1.6)
    return Object.assign(ring, { routes: plans.map((plan) => makeRoute(ring, plan)) })
}
export type Road = ReturnType<typeof buildRoad>

export function nearest(road: Road, x: number, z: number) {
    let d = Infinity,
        index = 0
    for (let i = 0; i < road.centers.length; i++) {
        const p = road.centers[i]
        const sq = (p.x - x) ** 2 + (p.z - z) ** 2
        if (sq < d) {
            d = sq
            index = i
        }
    }
    return { d: Math.sqrt(d), index, point: road.centers[index] }
}

export function stations(road: Road) {
    return places.map((place) => {
        const [x, , z] = knots[place.knot]
        const { point, index } = nearest(road, x, z)
        const n = road.normals[index]
        const position = { x: point.x + n.x * 2.2, z: point.z + n.z * 2.2, y: point.y + 1.45 }
        return { ...place, position, index, yaw: Math.atan2(n.x, n.z) }
    })
}

// Same strip topology for markings, bridge sides and the physical guardrails.
export function strip(road: Road, a: number, b: number, h: number, k: number, dash = false) {
    const count = road.centers.length
    const vertices = new Float32Array(count * 6)
    const indices: number[] = []
    for (let i = 0; i < count; i++) {
        const p = road.centers[i],
            n = road.normals[i]
        vertices.set([p.x + a * n.x, p.y + h, p.z + a * n.z, p.x + b * n.x, p.y + k, p.z + b * n.z], 6 * i)
        const u = 2 * i,
            v = (u + 2) % (count * 2)
        const q = road.centers[(i + 1) % count]
        if (junction(road.routes, i, Math.sign(a + b)) || entrance((p.x + q.x) / 2, (p.z + q.z) / 2, 0.48)) continue
        if (!dash || i % 6 < 3) indices.push(u, u + 1, v, v, u + 1, v + 1)
    }
    return { vertices, indices: new Uint32Array(indices) }
}

export function rails(road: Road) {
    return [-1, 1].map((s) => strip(road, s * 5.33, s * 5.33, -0.12, 1.05))
}
