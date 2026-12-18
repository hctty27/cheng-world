import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import * as THREE from 'three/webgpu'
import { ultraScreens } from '../sources/Game/Vehicles/UltraCockpit.js'
import { splitUltraCabinMirrorGlass } from '../sources/Game/Vehicles/UltraMirrors.js'
import { rigSu7Ultra } from '../sources/Game/Vehicles/rigSu7Ultra.js'
import { su7Ultra } from '../sources/data/vehicles.js'

test('Actual Ultra dashboard clears the display planes and preserves the exact OEM cabin mirror face', async () =>
{
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
    const doc = await io.read(fileURLToPath(new URL('../local-assets/xiaomi-su7-ultra.glb', import.meta.url)))
    const root = new THREE.Group()
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    function copyNode(node, parent)
    {
        const group = new THREE.Group()
        group.name = node.getName()
        new THREE.Matrix4().fromArray(node.getMatrix()).decompose(group.position, group.quaternion, group.scale)
        parent.add(group)
        for(const primitive of node.getMesh()?.listPrimitives() ?? [])
        {
            const positions = primitive.getAttribute('POSITION').getArray()
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
            const indices = primitive.getIndices()?.getArray()
            if(indices) geometry.setIndex(new THREE.BufferAttribute(indices, 1))
            const mesh = new THREE.Mesh(geometry, material)
            mesh.name = group.name
            group.add(mesh)
        }
        for(const child of node.listChildren()) copyNode(child, group)
    }
    for(const sceneNode of doc.getRoot().getDefaultScene().listChildren()) copyNode(sceneNode, root)
    const model = rigSu7Ultra(root, su7Ultra.fit)
    model.updateMatrixWorld(true)
    const chassis = model.getObjectByName('chassis')
    const lens = splitUltraCabinMirrorGlass(chassis)
    assert.ok(lens)
    assert.equal(lens.geometry.getAttribute('position').count / 3, 60)
    assert.equal(lens.housing.index.count + 180, lens.bakedGeometry.index.count)
    assert.equal(lens.frame.geometry, lens.bakedGeometry)
    lens.geometry.computeBoundingBox()
    const bounds = lens.geometry.boundingBox
    assert.ok(Math.abs(bounds.min.x - .193203) < .0003)
    assert.ok(Math.abs(bounds.max.x - bounds.min.x) < .0003)
    assert.ok(Math.abs(bounds.min.z - -.075211) < .0005 && Math.abs(bounds.max.z - .075208) < .0005)
    assert.ok(Math.abs(bounds.min.y - -.155659) < .0005 && Math.abs(bounds.max.y - -.121128) < .0005)
    const uv = lens.geometry.getAttribute('uv')
    const position = lens.geometry.getAttribute('position')
    for(let i = 0; i < uv.count; i++)
    {
        assert.ok(Math.abs(uv.getX(i) - (bounds.max.z - position.getZ(i)) / (bounds.max.z - bounds.min.z)) < 1e-6)
        assert.ok(Math.abs(uv.getY(i) - (bounds.max.y - position.getY(i)) / (bounds.max.y - bounds.min.y)) < 1e-6)
    }
    const dash = chassis.getObjectsByProperty('isMesh', true)
        .filter(node => /Dash_Texture/i.test(node.parent.name))
    assert.ok(dash.length)
    const eye = new THREE.Vector3(-0.08, -0.19, -0.26)
    const ray = new THREE.Raycaster()
    for(const spec of Object.values(ultraScreens))
    {
        for(const x of [ -.45, 0, .45 ])
        {
            for(const y of [ -.45, 0, .45 ])
            {
                const p = new THREE.Vector3(0, 0, spec.width * x)
                    .add(new THREE.Vector3(-Math.sin(spec.tilt), Math.cos(spec.tilt), 0).multiplyScalar(spec.height * y))
                    .add(new THREE.Vector3(...spec.center))
                const direction = p.clone().sub(eye)
                ray.set(eye, direction.clone().normalize())
                ray.far = direction.length() - 1e-5
                assert.equal(ray.intersectObjects(dash, false).length, 0, `baked dash blocks ${spec.width} at ${x},${y}`)
            }
        }
    }
})
