import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three/webgpu'
import { proInteriorDetails } from './su7ProCabinParts.js'

// The supplied Pro packs the light guide into the dashboard's details mesh.
// Clip the factory triangles to its UV stripe so the lit face follows the
// curved dashboard and leaves the steering wheel and display in front of it.
function clip(polygon, coordinate, limit, direction)
{
    return polygon.flatMap((point, i) => {
        const previous = polygon[(i + polygon.length - 1) % polygon.length]
        const current = coordinate(point)
        const prior = coordinate(previous)
        const inside = (current - limit) * direction >= 0
        const wasInside = (prior - limit) * direction >= 0
        const result = []
        if(inside !== wasInside)
        {
            const fraction = (limit - prior) / (current - prior)
            result.push({ u: previous.u + (point.u - previous.u) * fraction, p: previous.p.clone().lerp(point.p, fraction) })
        }
        if(inside) result.push(point)
        return result
    })
}

export function createSu7ProAmbientTrim(chassis)
{
    const dash = chassis.getObjectsByProperty('isMesh', true).find(mesh => proInteriorDetails.test(mesh.name))
    const geometry = dash?.geometry
    const pos = geometry?.getAttribute('position')
    const uv = geometry?.getAttribute('uv')
    const index = geometry?.index
    if(!pos || !uv || !index) return null

    chassis.updateWorldMatrix(true, true)
    const transform = new Matrix4().copy(chassis.matrixWorld).invert().multiply(dash.matrixWorld)
    const positions = []
    for(let i = 0; i < index.count; i += 3)
    {
        const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
        const us = ids.map(id => uv.getX(id))
        // These are the two ends of the factory strip in the texture atlas.
        if(Math.abs(Math.min(...us) - .9170) > .0006 || Math.abs(Math.max(...us) - .9438) > .0006) continue
        const points = ids.map(id => new Vector3().fromBufferAttribute(pos, id).applyMatrix4(transform))
        if(!points.every(({x,y,z}) => x > .35 && x < .43 && y > -.414 && y < -.365 && Math.abs(z) < .52))
            continue
        const u = point => point.u
        const z = point => point.p.z
        const stripe = clip(clip(points.map((p, j) => ({ p, u: us[j] })), u, .925, 1), u, .938, -1)
        // Match the Ultra's passenger-side placement, stopping before the door.
        const poly = clip(clip(stripe, z, .142, 1), z, .430, -1)
        for(let j = 1; j < poly.length - 1; j++)
        {
            for(const { p } of [poly[0], poly[j], poly[j + 1]])
                positions.push(p.x - .0009, p.y, p.z)
        }
    }
    if(!positions.length) return null
    const strip = new BufferGeometry()
    strip.setAttribute('position', new Float32BufferAttribute(positions, 3))
    const trim = new Mesh(strip, new MeshBasicMaterial({
        color: '#ffc185', transparent: true, opacity: 0,
        depthWrite: false, toneMapped: false
    }))
    trim.name = 'su7ProAmbientTrim'
    trim.visible = false
    chassis.add(trim)
    return trim
}
