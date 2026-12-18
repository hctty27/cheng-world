import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import * as THREE from 'three'
import { rigYu7, yu7CabinParts } from '../sources/Game/Vehicles/rigYu7.js'
import { createYu7HorizonGeometry, yu7MapFace, yu7SpeedKmh } from '../sources/Game/Vehicles/Yu7Displays.js'
import { yu7 } from '../sources/data/vehicles.js'

test('Actual compressed YU7 supplies four wheels, real rims and a centered spinning reference', async () =>
{
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
    const bytes = Buffer.concat([ '00', '01', '02', '03' ].map(part =>
        readFileSync(new URL(`../local-assets/yu7/xiaomi-yu7-2025.glb.${part}`, import.meta.url))))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), 'c66dbe7882c7de1d37dcf84839ed5f71b77a5943ef751d8991ca13d08f4bf26b')
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.match(gltf.asset.extras.author, /Ddiaz Design/)
    assert.match(gltf.asset.extras.source, /3b8daf98bbe54e1389e6bb107575105f$/)
    assert.match(gltf.asset.extras.license, /CC-BY-NC-SA-4.0/)
    const doc = await io.readBinary(bytes)
    const root = new THREE.Group()
    function copy(node, parent)
    {
        const part = new THREE.Group()
        part.name = node.getName()
        new THREE.Matrix4().fromArray(node.getMatrix()).decompose(part.position, part.quaternion, part.scale)
        parent.add(part)
        for(const primitive of node.getMesh()?.listPrimitives() ?? [])
        {
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.BufferAttribute(primitive.getAttribute('POSITION').getArray(), 3))
            const indices = primitive.getIndices()?.getArray()
            if(indices) geometry.setIndex(new THREE.BufferAttribute(indices, 1))
            const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
            mesh.name = part.name
            part.add(mesh)
        }
        for(const child of node.listChildren()) copy(child, part)
    }
    for(const node of doc.getRoot().getDefaultScene().listChildren()) copy(node, root)
    const rig = rigYu7(root, yu7.fit)
    const wheel = rig.getObjectByName('wheelCylinder')
    const body = rig.getObjectByName('bodyPainted')
    const drivingClone = rig.clone()
    assert.equal(drivingClone.getObjectsByProperty('name', yu7CabinParts.windshield).length, 1)
    assert.equal(drivingClone.getObjectsByProperty('name', yu7CabinParts.steeringWheel).length, 2)
    assert.ok(drivingClone.getObjectsByProperty('isMesh', true).some(mesh => /carInternal_SteeringWheel_Bottom/i.test(mesh.name)))

    const wheels = wheel.getObjectsByProperty('isMesh',true)
    assert.ok(wheels.some(mesh => /carTyre_02/i.test(mesh.name)))
    assert.ok(wheels.some(mesh => /WheelRim_.*ACAL09/i.test(mesh.name)))
    const hasPart = (mesh, pattern) => {
        for(let node = mesh; node && node !== body; node = node.parent)
            if(pattern.test(node.name)) return true
        return false
    }
    const bodyMeshes = body.getObjectsByProperty('isMesh',true)
    assert.ok(!bodyMeshes.some(mesh => hasPart(mesh, /carTyre_02/i)))
    assert.ok(bodyMeshes.some(mesh => hasPart(mesh, /carCaliper/i)))
    const bounds = new THREE.Box3().setFromObject(wheel)
    const size = bounds.getSize(new THREE.Vector3())
    assert.ok(Math.abs(size.y / 2 - yu7.fit.radius) < .01)
    assert.ok(Math.abs(bounds.getCenter(new THREE.Vector3()).y) < .005)

    // The replacement model itself calibrates the HyperVision strip, and the
    // map plane covers the OEM screen rather than floating outside the cabin.
    const chassis = drivingClone.getObjectByName('chassis')
    const horizon = createYu7HorizonGeometry(chassis)
    assert.ok(horizon, 'native windshield supports a close, curved projection')
    horizon.computeBoundingBox()
    const { min, max } = horizon.boundingBox
    assert.ok(max.x - min.x > .1, 'panel follows the raked and curved windshield')
    assert.equal(horizon.index.count, 120)
    assert.ok(min.y >= -.321 && max.y <= -.232)
    const dash = chassis.getObjectsByProperty('isMesh', true).filter(mesh => /carInternal_Dashboard/i.test(mesh.name))
    assert.equal(dash.length, 1)
    const eye = new THREE.Vector3(-.10, -.16, -.26), ray = new THREE.Raycaster()
    for(const x of [-.47, 0, .47])
    {
        for(const y of [-.47, 0, .47])
        {
            const p = new THREE.Vector3(...yu7MapFace.center)
                .add(new THREE.Vector3(0, 0, x * yu7MapFace.width))
                .add(new THREE.Vector3(-Math.sin(yu7MapFace.tilt), Math.cos(yu7MapFace.tilt), 0)
                    .multiplyScalar(y * yu7MapFace.height))
            const offset = p.clone().sub(eye)
            ray.set(eye, offset.clone().normalize())
            const hit = ray.intersectObjects(dash, false)[0]
            assert.ok(hit && hit.distance > offset.length() && hit.distance - offset.length() < .03,
                `map projection (${x}, ${y}) must sit just in front of the native glass`)
        }
    }
    for(const [ mps, kmh ] of [[ 0, 0 ], [ 20, 72 ], [ -10, 36 ], [ NaN, 0 ]])
        assert.equal(yu7SpeedKmh(mps), kmh)
})
