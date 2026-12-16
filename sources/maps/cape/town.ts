// One footprint for the street meshes, map, height queries and physical boundaries.
// Coordinates are [west, north, east, south]. Z increases towards the marina.
export type Rect = readonly [number, number, number, number]
export const townY = 4
export const junctions = [-114, -69]
export const lanes: Rect[] = junctions.flatMap((x) => [
    [x - 7, 40, x + 7, 108.5] as const,
    [x - 7, 119.5, x + 7, 128] as const
])
export const square: Rect = [-107, 40, -76, 86]
export const garden: Rect = [-100, 56, -83, 70]
export const marina: Rect = [-135, 128, -48, 149]
export const streets = [...lanes, square, marina]
export const stalls = Array.from({ length: 16 }, (_, i) => ({ x: -129 + i * 5, z: 144.5 }))

export function entrance(x: number, z: number, margin = 0) {
    return z > 102 && z < 126 && junctions.some((mid) => Math.abs(mid - x) < 7 + margin)
}
export function contains([west, north, east, south]: Rect, x: number, z: number) {
    return x >= west && x <= east && z >= north && z <= south
}
export function district(x: number, z: number) {
    if (contains(marina, x, z)) return '帆影港停车场'
    if (contains(garden, x, z)) return null
    if (streets.some((r) => contains(r, x, z))) return z >= 119.5 ? '码头路' : z < 86 ? '钟楼广场' : '海风街'
    return null
}
export function parked(x: number, z: number, speed: number, forwardZ: number) {
    return (
        speed < 0.25 &&
        Math.abs(forwardZ) > 0.97 &&
        Math.abs(z - 144.5) < 1.15 &&
        stalls.some((s) => Math.abs(s.x - x) < 1.25)
    )
}

// Deliberately leave the four ends that meet the ring road open.
export const walls: Rect[] = [
    [-121, 40, -62, 40],
    [-121, 40, -121, 108.5],
    [-62, 40, -62, 108.5],
    [-107, 86, -76, 86],
    [-107, 86, -107, 108.5],
    [-76, 86, -76, 108.5],
    [-100, 56, -83, 56],
    [-100, 70, -83, 70],
    [-100, 56, -100, 70],
    [-83, 56, -83, 70],
    [-135, 128, -121, 128],
    [-107, 128, -76, 128],
    [-62, 128, -48, 128],
    [-135, 128, -135, 149],
    [-48, 128, -48, 149],
    [-135, 149, -48, 149],
    ...junctions.flatMap((x) => [x - 7, x + 7].map((a) => [a, 119.5, a, 128] as const))
]

export function districtMesh() {
    const vertices: number[] = [],
        indices: number[] = []
    function quad(x: number, z: number, u: number, v: number, h: number) {
        const a = vertices.length / 3
        if (h) vertices.push(x, 3.96, z, x, 4 + h, z, u, 4 + h, v, u, 3.96, v)
        else vertices.push(x, 4, z, x, 4, v, u, 4, v, u, 4, z)
        indices.push(a, a + 1, a + 2, a, a + 2, a + 3)
    }
    for (const rect of streets) quad(...rect, 0)
    for (const rect of walls) quad(...rect, 1.05)
    return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) }
}
