import { crestHeight } from './leaps.js'
import { eastHeight } from './festival/layout.js'
import { ridgeGround } from './ridge.js'
import type { MapEnvironment } from '../../world/map/MapEnvironment.ts'

interface ClassicSurface {
    ice: { physical: { body: object } }
    iceRatio: { value: number }
}

// Resolve the live surface lazily. The world creates it after the physics controller.
export function classicEnvironment(surface: () => ClassicSurface | undefined): MapEnvironment {
    const water = { surfaceElevation: -0.3, depthElevation: -1.5 }
    return {
        water,
        resetBelow: water.depthElevation,
        groundHeight: p => crestHeight(p) || (p.x >= 96 ? eastHeight(p.x,p.z) : ridgeGround(p)),
        // Keep the original damping threshold independent of the rendered waterline.
        isSubmerged: position => position.y < 0 || water.surfaceElevation > 0,
        wheelSlip(ground, normal) {
            const current = surface()
            if (!ground || !current || ground.parent() !== current.ice.physical.body) return normal
            return normal + (0.04 - normal) * current.iceRatio.value
        }
    }
}
