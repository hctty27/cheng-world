import { Matrix4, MeshStandardMaterial, Vector3 } from 'three'

export const proBadgeMaterialName = 'su7ProSatinBlackRearLettering'

// The vendor GLB combines all rear lettering with the "details" primitive.
// These bounds select only the original raised glyphs, in mounted chassis
// coordinates. The central xiaomi emblem and bumper/lamps share this primitive.
export function su7ProBadgeAt({ x, y, z })
{
    if(x > -1.632 || y < -.526 || y > -.503) return null
    if(z >= -.335 && z <= -.220) return 'beijing'
    if(z >= .234 && z <= .285) return 'su7'
    if(z >= .291 && z <= .335) return 'max'
    return null
}

export function mountSu7ProBadges(chassis)
{
    chassis.updateWorldMatrix(true, true)
    const source = chassis.getObjectsByProperty('isMesh', true)
        .find(mesh => /SM_RearKit.*_Base_062_.*Details_MAT/i.test(mesh.name))
    const original = source?.geometry
    const position = original?.getAttribute('position')
    const index = original?.index
    if(!position || !index) return

    const toChassis = new Matrix4().copy(chassis.matrixWorld).invert().multiply(source.matrixWorld)
    const point = new Vector3()
    const labels = Array.from({ length: position.count }, (_, i) =>
        su7ProBadgeAt(point.fromBufferAttribute(position, i).applyMatrix4(toChassis)))
    const retained = [], black = { beijing: [], su7: [] }
    let maxRemoved = 0
    for(let i = 0; i < index.count; i += 3)
    {
        const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
        const tag = labels[a] === labels[b] && labels[a] === labels[c] ? labels[a] : null
        if(tag === 'max') maxRemoved += 3
        else (tag ? black[tag] : retained).push(a, b, c)
    }
    // Fail closed if a replacement model does not have the expected lettering.
    if(!maxRemoved || !black.beijing.length || !black.su7.length) return
    const blackMaterial = new MeshStandardMaterial({ name: proBadgeMaterialName, color: '#161616', metalness: .26, roughness: .35 })
    for(const [name, indices] of Object.entries(black))
    {
        const badge = source.clone(false)
        badge.name = name === 'beijing' ? 'su7ProBeijingRearBadge' : 'su7ProSU7RearBadge'
        badge.material = blackMaterial
        badge.geometry = original.clone().setIndex(indices)
        badge.geometry.clearGroups()
        source.parent.add(badge)
    }
    source.geometry = original.clone().setIndex(retained)
    source.geometry.clearGroups()
}
