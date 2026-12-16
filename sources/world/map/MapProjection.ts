export interface MapBounds {
    readonly centerX: number
    readonly centerZ: number
    readonly width: number
    readonly depth: number
}

type Position = { x: number, z: number } | { x: number, y: number }

const clamp01 = (n: number) => Math.max(0, Math.min(1, n))

/** World +Z points down on the map. Legacy 2D markers store Z in y. */
export function createMapProjection({ centerX, centerZ, width, depth }: MapBounds) {
    if (![centerX, centerZ, width, depth].every(Number.isFinite) || width <= 0 || depth <= 0)
        throw new RangeError('Map bounds require a finite center and positive finite dimensions')

    return (position: Position) => {
        const z = 'z' in position ? position.z : position.y
        return {
            x: clamp01((position.x - centerX) / width + 0.5),
            y: clamp01((z - centerZ) / depth + 0.5)
        }
    }
}
