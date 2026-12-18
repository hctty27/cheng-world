import { Box3, Group, Matrix4, Mesh, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { extractTourbillonCabin } from './tourbillonCabinParts.js'

// Model-space wheel centers measured from the attached asset, following the
// +Z bonnet convention. Normalize the measured axle span to the game's units.
export const tourbillonSourceScale = 2 / 0.02735
export const tourbillonFit = {
    x: 1, z: .628, radius: .266, wheelY: -.74, restLength: 1.07,
    closeFenders: true,
    trail: [ -1.64, -.48, .53 ],
    colliders: [
        [1.48, .22, .69, 0, -.55],
        [.55, .15, .54, -.15, -.19]
    ]
}

const axleNames = ['Front L','Front R','Rear L','Rear R']

// The source divides each rim into ~190 meshes and the four brake calipers
// into ~450. Batch compatible rigid, opaque pieces while preserving their UV
// atlas, normals, material and transforms. Leave all glass/alpha trim alone.
function batchOpaque(target, pieces, label)
{
    target.updateWorldMatrix(true, false)
    const basis = new Matrix4().copy(target.matrixWorld).invert()
    const groups = new Map()
    for(const mesh of pieces)
    {
        if(!mesh.geometry.index || Array.isArray(mesh.material) || mesh.material.transparent ||
            mesh.material.alphaTest > 0 || mesh.material.transmission > 0 ||
            mesh.isSkinnedMesh || Object.keys(mesh.geometry.morphAttributes).length ||
            !Object.values(mesh.geometry.attributes).every(attr => !attr.isInterleavedBufferAttribute))
            continue
        const signature = Object.entries(mesh.geometry.attributes).sort(([a], [b]) => a.localeCompare(b))
            .map(([name, attr]) => [name, attr.array.constructor.name, attr.itemSize, attr.normalized].join(':')).join('|')
        const key = mesh.material.uuid + '|' + signature
        if(!groups.has(key)) groups.set(key, [])
        groups.get(key).push(mesh)
    }
    for(const meshes of groups.values())
    {
        if(meshes.length < 2) continue
        const piecesWithTransforms = meshes.map(mesh =>
        {
            mesh.updateWorldMatrix(true, false)
            const relative = new Matrix4().multiplyMatrices(basis, mesh.matrixWorld)
            const geometry = mesh.geometry.clone().applyMatrix4(relative)
            // Mirrored wheel/brake instances invert triangle orientation when
            // their transforms are baked. Preserve both winding and tangents.
            if(relative.determinant() < 0)
            {
                const { index } = geometry
                for(let i=0; i+2<index.count; i+=3)
                {
                    const b = index.getX(i+1)
                    index.setX(i+1,index.getX(i+2))
                    index.setX(i+2,b)
                }
                const tangent = geometry.getAttribute('tangent')
                if(tangent?.itemSize === 4)
                    for(let i=0; i<tangent.count; i++) tangent.setW(i, -tangent.getW(i))
            }
            return geometry
        })
        const joined = mergeGeometries(piecesWithTransforms)
        piecesWithTransforms.forEach(geometry => geometry.dispose())
        if(!joined) continue
        for(const mesh of meshes) mesh.removeFromParent()
        const combined = new Mesh(joined, meshes[0].material)
        combined.name = label
        target.add(combined)
    }
}

export function rigTourbillon(source, fit = tourbillonFit)
{
    const raw = source.clone(true)
    const wheels = axleNames.map(name =>
        raw.getObjectByName(`3DWheel ${name}`) ??
        raw.getObjectByName(`3DWheel_${name.replace(' ', '_')}`))
    if(wheels.some(wheel => !wheel)) throw new Error('Incomplete Tourbillon axle geometry')

    const scene = new Group()
    const chassis = new Group()
    chassis.name = 'chassis'
    const body = new Group()
    body.name = 'bodyPainted'
    chassis.add(body)
    const wheelContainer = new Group()
    wheelContainer.name = 'wheelContainer'
    const wheelCylinder = new Group()
    wheelCylinder.name = 'wheelCylinder'
    wheelContainer.add(wheelCylinder)
    scene.add(chassis, wheelContainer)
    body.add(raw)

    raw.scale.multiplyScalar(tourbillonSourceScale)
    raw.rotation.y += Math.PI / 2
    raw.updateWorldMatrix(true, true)
    const centers = wheels.map(wheel => new Box3().setFromObject(wheel).getCenter(new Vector3()))
    const frontLeft = centers[0]
    if(frontLeft.x <= centers[2].x || frontLeft.z >= 0)
        throw new Error('Incorrect Tourbillon axle orientation')

    const canonical = wheels[0]
    wheelCylinder.attach(canonical)
    batchOpaque(canonical, canonical.getObjectsByProperty('isMesh', true), 'tourbillonRotatingWheel')
    canonical.position.sub(frontLeft)
    wheels.slice(1).forEach(wheel => wheel.removeFromParent())
    // Caliper material names are independent of skin/group names even in a
    // GLTFLoader clone; the surviving brakes remain attached to the body.
    const brakePieces = raw.getObjectsByProperty('isMesh', true).filter(mesh => /Callipers/i.test(mesh.material?.name))
    batchOpaque(raw, brakePieces, 'tourbillonStaticCalipers')
    raw.position.x -= centers.reduce((sum, point) => sum + point.x, 0) / 4
    raw.position.y += fit.wheelY - centers.reduce((sum, point) => sum + point.y, 0) / 4
    extractTourbillonCabin(chassis)
    return scene
}
