import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three/webgpu'
import { dayCycleStops } from '../Cycles/dayCycleTiming.js'
import { smoothstep } from '../utilities/maths.js'

const [, [, brightEnd], , [, nightStart], [, nightEnd], , [, brightStart]] = dayCycleStops

export function ultraAmbientStrength(progress)
{
    if(!Number.isFinite(progress)) return 0
    const phase = progress >= 0 && progress <= 1 ? progress : ((progress % 1) + 1) % 1
    return smoothstep(phase, brightEnd, nightStart) * (1 - smoothstep(phase, nightEnd, brightStart))
}

export function createUltraAmbientTrim(chassis)
{
    const dash = chassis.getObjectsByProperty('isMesh', true)
        .find(mesh => /carInternal_Dashboard.*Dash_Texture/i.test(mesh.name))
    if(!dash) return null

    // Sample the native passenger-side trim directly, between the center
    // screen bezel and the far end of the dash. +X is forward in chassis space.
    // The narrow strip follows the existing curvature, including on car pitch.
    const startZ = .142, endZ = .430, centerY = -.404, halfWidth = .00125
    const columns = 24, depthClearance = .0016
    const positions = [], indices = []
    const ray = new Raycaster()
    const point = new Vector3()
    chassis.updateWorldMatrix(true, true)
    const forward = new Vector3(1, 0, 0).transformDirection(chassis.matrixWorld)
    for(let column = 0; column <= columns; column++)
    {
        const ratio = column / columns
        const z = startZ + (endZ - startZ) * ratio
        const edge = .3 + .7 * Math.min(1, column, columns - column)
        for(const sign of [-1, 1])
        {
            const y = centerY + sign * halfWidth * edge
            ray.set(chassis.localToWorld(point.set(.25, y, z)), forward)
            const hit = ray.intersectObject(dash, false)[0]
            if(!hit) return null
            chassis.worldToLocal(point.copy(hit.point))
            if(point.x < .34 || point.x > .39) return null
            positions.push(point.x - depthClearance, y, z)
        }
        if(column)
        {
            const i = (column - 1) * 2
            indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
        }
    }

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    // A depth-tested display color only: no point light, no material emissions
    // onto other parts, and no HDR values for the game's bloom pass.
    const material = new MeshBasicMaterial({
        color: new Color('#ff9d5c'), transparent: true, opacity: 0,
        depthWrite: false, toneMapped: false
    })
    const trim = new Mesh(geometry, material)
    trim.name = 'ultraAmbientTrim'
    trim.visible = false
    chassis.add(trim)
    return trim
}
