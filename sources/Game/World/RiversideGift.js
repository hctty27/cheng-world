import * as THREE from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const shell = new RoundedBoxGeometry(1.94, 1.86, 1.94, 1, .053)
const lid = new RoundedBoxGeometry(2, .22, 2, 1, .05)
const unit = new THREE.BoxGeometry()
const ribbonLoop = new THREE.TorusGeometry(.22, .043, 6, 14)

function createKeepsake(gold)
{
    const shape = new THREE.Shape()
    for(let i = 0; i < 10; i++)
    {
        const angle = Math.PI / 2 + i * Math.PI / 5
        const radius = i % 2 === 0 ? .50 : .23
        const x = Math.cos(angle) * radius
        const y = Math.sin(angle) * radius
        if(i === 0) shape.moveTo(x, y)
        else shape.lineTo(x, y)
    }
    shape.closePath()
    const star = new THREE.Group()
    star.name = 'giftKeepsake'
    star.position.y = -.40
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
        depth: .11, bevelEnabled: true, bevelThickness: .034, bevelSize: .048, bevelSegments: 2
    }), gold)
    frame.position.z = -.055
    const face = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicNodeMaterial({
        color: '#ffd781', opacity: .58, transparent: true, side: THREE.DoubleSide, depthWrite: false
    }))
    face.scale.setScalar(.80)
    face.position.z = .094
    face.name = 'giftKeepsakeGlow'
    star.add(frame, face)
    return star
}

export function createRiversideGift(wrap, gold, lining, openable)
{
    const group = new THREE.Group()
    const hinge = new THREE.Group()
    hinge.position.set(0, .90, -.94)
    group.add(hinge)
    const bucket = new Map()
    const surprise = openable ? createKeepsake(gold) : null
    if(surprise) group.add(surprise)
    const add = (parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
    {
        const node = new THREE.Object3D()
        node.position.set(x, y, z)
        node.scale.set(sx, sy, sz)
        node.rotation.set(rx, ry, rz)
        node.updateMatrix()
        const g = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(node.matrix)
        if(!bucket.has(parent)) bucket.set(parent, new Map())
        const byMaterial = bucket.get(parent)
        if(!byMaterial.has(material)) byMaterial.set(material, [])
        byMaterial.get(material).push(g)
    }

    if(openable)
    {
        // Wall thickness and a separate lining are visible when the hinge opens.
        add(group, unit, lining, 0, -.83, 0, 1.82, .21, 1.82)
        // A raised cushion cradles the gold keepsake in the bottom of the box.
        add(group, shell, wrap, 0, -.68, 0, .67, .062, .67)
        for(const side of [-1, 1])
        {
            add(group, unit, wrap, side * .91, -.015, 0, .13, 1.79, 1.93)
            add(group, unit, wrap, 0, -.015, side * .91, 1.69, 1.79, .13)
            add(group, unit, lining, side * .835, .025, 0, .022, 1.68, 1.66)
            add(group, unit, lining, 0, .025, side * .835, 1.66, 1.68, .022)
        }
    }
    else
        add(group, shell, wrap, 0, -.04, 0)

    // The ribbon continues across all four sides and through the lid.
    for(const side of [-1, 1])
    {
        add(group, unit, gold, 0, -.03, side * .978, .24, 1.78, .022)
        add(group, unit, gold, side * .978, -.03, 0, .022, 1.78, .24)
    }
    add(hinge, lid, wrap, 0, .09, .94)
    add(hinge, unit, gold, 0, .207, .94, .24, .023, 1.977)
    add(hinge, unit, gold, 0, .208, .94, 1.976, .023, .24)
    for(const side of [-1, 1])
    {
        // Three-dimensional satin loops fold inward to one central knot.
        add(hinge, ribbonLoop, gold, side * .198, .282, .94, 1.26, .52, .86, -1.08, 0, side * .32)
        add(hinge, unit, gold, side * .14, .224, 1.15, .14, .025, .41, 0, side * .26)
    }
    add(hinge, unit, gold, 0, .263, .94, .22, .112, .168, 0, .12)
    if(openable)
    {
        // Ivory keepsake tag on the front of the wide, wine-red box.
        add(group, unit, lining, -.34, .52, .995, .27, .34, .03, 0, 0, -.20)
        add(group, unit, gold, -.31, .71, 1.019, .06, .13, .022, 0, 0, -.20)
    }
    for(const [parent, byMaterial] of bucket)
        for(const [material, parts] of byMaterial)
        {
            parent.add(new THREE.Mesh(mergeGeometries(parts), material))
            for(const part of parts) part.dispose()
        }
    return { group, hinge, surprise }
}
