import { DoubleSide, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, Vector3 } from 'three'

export const proBadgeMaterialName = 'su7ProSatinBlackRearLettering'
export const su7BadgeShiftRight = .059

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

function slideBadgeOnTrunk(chassis, badge, localToChassis, indices)
{
    const panel = chassis.getObjectsByProperty('isMesh', true)
        .find(mesh => /SM_RearKit.*_Base_057_.*MAT_CarPaint_SU7_Base1/i.test(mesh.name))
    if(!panel) return
    const probeMaterial = new MeshBasicMaterial({ side: DoubleSide })
    const probe = new Mesh(panel.geometry, probeMaterial)
    probe.matrixWorld.copy(chassis.matrixWorld).invert().multiply(panel.matrixWorld)
    const ray = new Raycaster(new Vector3(), new Vector3(1, 0, 0), 0, .9)
    const panelDepth = (y, z) =>
    {
        ray.ray.origin.set(-2.2, y, z)
        return ray.intersectObject(probe, false)[0]?.point.x
    }
    const pos = badge.geometry.getAttribute('position')
    const toBadge = localToChassis.clone().invert()
    const point = new Vector3()
    const changes = []
    const vertices = new Set(indices)
    for(const index of vertices)
    {
        point.fromBufferAttribute(pos,index).applyMatrix4(localToChassis)
        const before = panelDepth(point.y, point.z)
        const z = point.z + su7BadgeShiftRight
        const after = panelDepth(point.y, z)
        // Keep the glyph's original depth above the painted trunk and its
        // exact height; move it along the panel, not straight through space.
        if(!Number.isFinite(before) || !Number.isFinite(after) ||
            Math.abs(point.x - before) > .025 || Math.abs(after - before) > .03) break
        point.set(point.x + after - before, point.y, z).applyMatrix4(toBadge)
        changes.push([index, point.x, point.y, point.z])
    }
    probeMaterial.dispose()
    if(changes.length !== vertices.size) return
    for(const [index,x,y,z] of changes) pos.setXYZ(index,x,y,z)
    pos.needsUpdate = true
    badge.geometry.computeBoundingBox()
    badge.geometry.computeBoundingSphere()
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
        if(name === 'su7') slideBadgeOnTrunk(chassis, badge, toChassis, indices)
        source.parent.add(badge)
    }
    source.geometry = original.clone().setIndex(retained)
    source.geometry.clearGroups()
}
