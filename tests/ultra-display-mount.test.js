import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import * as THREE from 'three/webgpu'
import { ultraScreens } from '../sources/Game/Vehicles/UltraCockpit.js'
import { rigSu7Ultra } from '../sources/Game/Vehicles/rigSu7Ultra.js'
import { su7Ultra } from '../sources/data/vehicles.js'

test('Ultra displays clear the baked dashboard under the actual wheel-centered rig transform', async () =>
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
            group.add(new THREE.Mesh(geometry, material))
        }
        for(const child of node.listChildren()) copyNode(child, group)
    }
    for(const sceneNode of doc.getRoot().getDefaultScene().listChildren()) copyNode(sceneNode, root)
    const model = rigSu7Ultra(root, su7Ultra.fit)
    model.updateMatrixWorld(true)
    const dash = model.getObjectByName('chassis').getObjectsByProperty('isMesh', true)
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
