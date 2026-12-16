export interface Position {
    readonly x: number
    readonly y: number
    readonly z: number
}

export interface GroundCollider {
    parent(): unknown
}

export interface MapEnvironment {
    readonly water: { surfaceElevation: number, depthElevation: number } | null
    readonly resetBelow: number | null
    groundHeight(position: Position): number
    isSubmerged(position: Position): boolean
    wheelSlip(ground: GroundCollider | null, normalSlip: number): number
}

/** Dry maps may extend below zero. The map owns its road heights and fall limit. */
export function dryEnvironment(overrides: Partial<Omit<MapEnvironment, 'water'>> = {}): MapEnvironment {
    return {
        water: null,
        resetBelow: null,
        groundHeight: () => 0,
        isSubmerged: () => false,
        wheelSlip: (_, normal) => normal,
        ...overrides
    }
}
