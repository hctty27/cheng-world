import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import * as THREE from 'three/webgpu'
import { ultraScreens } from '../sources/Game/Vehicles/UltraCockpit.js'
import { splitUltraSteeringGeometry, ultraSteeringAxis, ultraSteeringCenter } from '../sources/Game/Vehicles/UltraSteering.js'
import { splitUltraCabinMirrorGlass } from '../sources/Game/Vehicles/UltraMirrors.js'
import { rigSu7Ultra, ultraCabinParts } from '../sources/Game/Vehicles/rigSu7Ultra.js'
import { su7Ultra } from '../sources/data/vehicles.js'

test('Actual Ultra dashboard clears the display planes and preserves the OEM mirror face and its dark outer bezel', async () =>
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
    const wheel = chassis.getObjectByName(ultraCabinParts.steeringWheel)
    const split = splitUltraSteeringGeometry(chassis, wheel)
    assert.ok(split, 'actual Draco assembly contains moving and fixed pieces')
    assert.equal(split.moving.index.count + split.stationary.index.count, wheel.geometry.index.count)
    const fromWheel = chassis.matrixWorld.clone().invert().multiply(wheel.matrixWorld)
    const span = geometry => {
        const bounds = new THREE.Box3()
        const point = new THREE.Vector3()
        for(const i of geometry.index.array)
            bounds.expandByPoint(point.fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(fromWheel))
        return bounds
    }
    const wheelBounds = span(split.moving)
    const columnBounds = span(split.stationary)
    assert.ok(wheelBounds.min.x < .21 && wheelBounds.max.x < .345, 'the rim, spokes and moving buttons stay together')
    assert.ok(columnBounds.min.x > .255 && columnBounds.max.x > .46, 'both stalks and the rear column stay fixed')
    assert.ok(wheelBounds.min.z < -.375 && wheelBounds.max.z > -.14, 'both original grips are preserved')
    assert.ok(Math.abs(wheelBounds.getCenter(new THREE.Vector3()).z - ultraSteeringCenter[2]) < .001)
    const center = new THREE.Vector3(...ultraSteeringCenter)
    const oldCenter = new THREE.Vector3(.2323, -.3682, -.2567)
    const oldAxis = new THREE.Vector3(-.914, .406, 0).normalize()
    const before = center.clone().sub(oldCenter).applyAxisAngle(oldAxis, 2.2).add(oldCenter)
    assert.ok(before.distanceTo(center) > .012, 'old axis shifted the actual rim centroid at full lock')
    const onShaft = center.clone().addScaledVector(ultraSteeringAxis, .03)
    assert.ok(onShaft.clone().sub(center).applyAxisAngle(ultraSteeringAxis, -2.2).add(center).distanceTo(onShaft) < 1e-10)
    const lens = splitUltraCabinMirrorGlass(chassis)
    assert.ok(lens)
    assert.equal(lens.geometry.getAttribute('position').count / 3, 140)
    assert.equal(lens.housing.index.count + 420, lens.bakedGeometry.index.count)
    assert.equal(lens.frame.geometry, lens.bakedGeometry)
    lens.geometry.computeBoundingBox()
    const bounds = lens.geometry.boundingBox
    assert.ok(Math.abs(bounds.min.x - .193203) < .0003)
    assert.ok(Math.abs(bounds.max.x - .19333) < .0003)
    assert.ok(Math.abs(bounds.min.z - -.07571) < .0005 && Math.abs(bounds.max.z - .07571) < .0005)
    assert.ok(Math.abs(bounds.min.y - -.15613) < .0005 && Math.abs(bounds.max.y - -.12060) < .0005)
    const uv = lens.geometry.getAttribute('uv')
    const position = lens.geometry.getAttribute('position')
    for(let i = 0; i < uv.count; i++)
    {
        assert.ok(Math.abs(uv.getX(i) - (bounds.max.z - position.getZ(i)) / (bounds.max.z - bounds.min.z)) < 1e-6)
        assert.ok(Math.abs(uv.getY(i) - (bounds.max.y - position.getY(i)) / (bounds.max.y - bounds.min.y)) < 1e-6)
    }
    // The projector retains just a slim bezel inside the native map screen.
    assert.ok(ultraScreens.map.width > .226 && ultraScreens.map.width < .2368)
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
