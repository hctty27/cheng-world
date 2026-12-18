import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import * as THREE from 'three'
import { rigYu7, yu7CabinParts } from '../sources/Game/Vehicles/rigYu7.js'
import { Yu7AmbientTrim } from '../sources/Game/Vehicles/Yu7AmbientTrim.js'
import { Yu7Steering, yu7SteeringAxis, yu7SteeringCenter } from '../sources/Game/Vehicles/Yu7Steering.js'
import { yu7MapFace } from '../sources/Game/Vehicles/Yu7Displays.js'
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

    // Verify the map sits immediately in front of the native center screen.
    const chassis = drivingClone.getObjectByName('chassis')
    chassis.updateWorldMatrix(true, true)

    const wheelParts = drivingClone.getObjectsByProperty('name', yu7CabinParts.steeringWheel)
    const outerRim = wheelParts.find(part => /SteeringWheel_Top_4/.test(part.parent.name))
    const position = outerRim.geometry.getAttribute('position')
    const rimToChassis = chassis.matrixWorld.clone().invert().multiply(outerRim.matrixWorld)
    const point = new THREE.Vector3(), uniqueGrips = new Set(), residuals = []
    for(let i = 0; i < position.count; i++)
    {
        point.fromBufferAttribute(position, i).applyMatrix4(rimToChassis).sub(yu7SteeringCenter)
        if(Math.abs(point.z) < .07) continue
        const key = point.toArray().join(',')
        if(uniqueGrips.has(key)) continue
        uniqueGrips.add(key)
        const depth = point.dot(yu7SteeringAxis)
        const radius = Math.sqrt(point.lengthSq() - depth ** 2)
        residuals.push(Math.abs(Math.hypot(radius - .10938, depth) - .01254))
    }
    residuals.sort((a, b) => a - b)
    assert.ok(residuals.length > 500 && residuals[Math.floor(residuals.length / 2)] < .002,
        'new axis runs through the actual circular grip cross sections')
    const oldCenter = new THREE.Vector3(.2, -.348, -.2604)
    const oldAxis = new THREE.Vector3(-.906, .424, 0).normalize()
    const nativeRimOrbit = yu7SteeringCenter.clone().sub(oldCenter).applyAxisAngle(oldAxis, 2.2).add(oldCenter)
    assert.ok(nativeRimOrbit.distanceTo(yu7SteeringCenter) > .038, 'old hub centroid drifted visibly at full steering')

    const factoryParents = wheelParts.map(p => p.parent)
    const column = chassis.getObjectsByProperty('isMesh', true).find(mesh => /SteeringWheel_Bottom/.test(mesh.name))
    const matrixBefore = column.matrixWorld.clone()
    const pivot = new Yu7Steering(chassis)
    for(const part of wheelParts) assert.equal(part.parent, pivot.wheel)
    const up = new THREE.Vector3(yu7SteeringAxis.y, -yu7SteeringAxis.x, 0)
    for(let i = 0; i < 6; i++) pivot.update(.5, .1)
    assert.ok(up.clone().applyQuaternion(pivot.wheel.quaternion).z < 0, 'positive input rotates the top of the rim left')
    for(let i = 0; i < 6; i++) pivot.update(-.5, .1)
    assert.ok(up.clone().applyQuaternion(pivot.wheel.quaternion).z > 0, 'negative input rotates the top of the rim right')
    chassis.updateWorldMatrix(true, true)
    assert.ok(column.matrixWorld.equals(matrixBefore), 'indicator and wiper column are fixed')
    pivot.dispose()
    for(const [i, part] of wheelParts.entries()) assert.equal(part.parent, factoryParents[i])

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

    const ambient = new Yu7AmbientTrim(chassis)
    assert.deepEqual(ambient.strips.map(strip => strip.name), ['yu7AmbientDashboard', 'yu7AmbientDriverDoor', 'yu7AmbientPassengerDoor'])
    assert.equal(ambient.material.depthTest, true)
    assert.equal(ambient.material.depthWrite, false)
    assert.ok(Math.max(...ambient.material.color.toArray()) <= 1)
    const doorMeshes = chassis.getObjectsByProperty('isMesh', true)
        .filter(mesh => /carInternal_DoorFront.*Int_DoorF/i.test(mesh.name))
    for(const [j, strip] of ambient.strips.entries())
    {
        const verts = strip.geometry.getAttribute('position')
        const normal = j === 0 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, j === 1 ? -1 : 1)
        const native = j === 0 ? dash : doorMeshes
        for(let i = 0; i < verts.count; i++)
        {
            const p = new THREE.Vector3().fromBufferAttribute(verts, i)
            ray.set(p, normal)
            ray.far = .0025
            assert.equal(ray.intersectObjects(native, false).length > 0, true, `${strip.name} follows the native face at sample ${i}`)
        }
    }
    ambient.update(.5)
    assert.ok(ambient.strips.every(strip => strip.visible))
    assert.equal(ambient.material.opacity, .54)
    ambient.update(.2875)
    assert.ok(Math.abs(ambient.material.opacity - .27) < 1e-10)
    ambient.update(.1)
    assert.ok(ambient.strips.every(strip => !strip.visible))
    ambient.dispose()
    assert.ok(ambient.strips.every(strip => strip.parent === null))
})
