import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import { Box3, BufferGeometry, BufferAttribute, Group, Matrix4, Mesh, PropertyBinding, Vector3 } from 'three'
import { rigVisionGt } from '../sources/Game/Vehicles/rigVisionGt.js'
import { rigPorsche911 } from '../sources/Game/Vehicles/rigPorsche911.js'
import { rigRoadster } from '../sources/Game/Vehicles/rigRoadster.js'
import { instantiateVehicleWheel, vehicleWheelYaw } from '../sources/Game/Vehicles/vehicleWheel.js'
import { teslaRoadster, porsche911, visionGt } from '../sources/data/vehicles.js'
import { raceLeaderboardPacket } from '../sources/Game/Racing/RaceLeaderboardClient.js'

async function readGeometry(bytes)
{
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
    const doc = await io.readBinary(bytes)
    const scene = new Group()
    function copy(node, parent)
    {
        const part = new Group()
        part.name = PropertyBinding.sanitizeNodeName(node.getName())
        new Matrix4().fromArray(node.getMatrix()).decompose(part.position, part.quaternion, part.scale)
        parent.add(part)
        for(const primitive of node.getMesh()?.listPrimitives() ?? [])
        {
            const geo = new BufferGeometry().setAttribute('position', new BufferAttribute(primitive.getAttribute('POSITION').getArray(), 3))
            const mesh = new Mesh(geo)
            mesh.material.name = primitive.getMaterial()?.getName() ?? ''
            part.add(mesh)
        }
        for(const child of node.listChildren()) copy(child, part)
    }
    for(const node of doc.getRoot().getDefaultScene().listChildren()) copy(node, scene)
    return scene
}

test('The compressed and credited Roadster supplies all four centered rotating wheels', async () =>
{
    const bytes = readFileSync(new URL('../local-assets/tesla-roadster-2020.glb', import.meta.url))
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.match(gltf.asset.extras.license, /CC-BY-4.0/)
    assert.match(gltf.asset.extras.author, /metarex\.4d/)
    assert.ok(bytes.length < 4 * 1024 * 1024)
    const scene = await readGeometry(bytes)
    const rig = rigRoadster(scene, teslaRoadster.fit)
    const wheels = rig.getObjectByName('wheelContainer')
    const chassis = rig.getObjectByName('chassis')
    assert.equal(wheels.children.length, 4)
    assert.equal(chassis.children[0].name, 'bodyPainted')
    assert.equal(chassis.getObjectsByProperty('name', 'TRDEF-WheelFtR').length, 0)
    assert.equal(chassis.getObjectsByProperty('isMesh', true).length > 70, true)
    for(let i = 0; i < 4; i++)
    {
        const { container, mirrored } = instantiateVehicleWheel(wheels, i)
        const b = new Box3().setFromObject(container, true)
        assert.equal(mirrored, false)
        assert.equal(container.name, 'wheelVariant' + i)
        assert.ok(Math.abs(b.getSize(new Vector3()).y / 2 - teslaRoadster.fit.radius) < .005)
        assert.ok(Math.abs(b.getCenter(new Vector3()).y) < .005)
    }
    assert.equal(instantiateVehicleWheel(new Group(), 0).container.rotation.y, Math.PI)
    assert.equal(instantiateVehicleWheel(new Group(), 1).container.rotation.y, 0)
})

test('The shared leaderboard accepts Roadster data without a separate board', () =>
{
    assert.ok(raceLeaderboardPacket({
        track: 'circuit-main', car: teslaRoadster.id, circuitResetTime: 1982688000000, circuitLeaderboard: []
    }))
})

test('The Porsche fixture includes independently centered rims and retains its share-alike licence', async () =>
{
    const bytes = readFileSync(new URL('../local-assets/porsche-911-carrera-4s.glb', import.meta.url))
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.match(gltf.asset.extras.license, /CC-BY-SA-4.0/)
    assert.match(gltf.asset.extras.author, /Karol Miklas/)
    assert.ok(bytes.length < 3 * 1024 * 1024)
    const rig = rigPorsche911(await readGeometry(bytes), porsche911.fit)
    const wheels = rig.getObjectByName('wheelContainer')
    assert.equal(wheels.children.length, 4)
    assert.ok(rig.getObjectsByProperty('name', 'porscheFinishLayer').length > 0)
    assert.ok(rig.getObjectsByProperty('isMesh', true).some(mesh => mesh.material.name === 'porscheSilverPaint'))
    for(let i = 0; i < 4; i++)
    {
        const { container, mirrored } = instantiateVehicleWheel(wheels, i)
        const b = new Box3().setFromObject(container, true)
        assert.equal(mirrored, false)
        assert.ok(Math.abs(b.getSize(new Vector3()).y / 2 - porsche911.fit.radius) < .009)
        assert.ok(Math.abs(b.getCenter(new Vector3()).y) < .006)
    }
    assert.ok(raceLeaderboardPacket({
        track: 'circuit-main', car: porsche911.id, circuitResetTime: 1982688000000, circuitLeaderboard: []
    }))
})

test('Steering respects geometry already authored for each side', () =>
{
    assert.equal(vehicleWheelYaw(false, 0, .3), .3)
    assert.equal(vehicleWheelYaw(true, 0, .3), Math.PI + .3)
    assert.equal(vehicleWheelYaw(false, 1, -.4), -.4)
    assert.equal(vehicleWheelYaw(true, 2, .3), Math.PI)
    assert.equal(vehicleWheelYaw(false, 3, .3), 0)
})

test('Vision GT preserves the credited model and supplies four full wheels', async () =>
{
    const bytes = readFileSync(new URL('../local-assets/xiaomi-vision-gt.glb', import.meta.url))
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.match(gltf.asset.extras.author, /hartwelkisaka/)
    assert.match(gltf.asset.extras.license, /CC-BY-4.0/)
    assert.ok(bytes.length < 3 * 1024 * 1024)
    const rig = rigVisionGt(await readGeometry(bytes), visionGt.fit)
    const wheels = rig.getObjectByName('wheelContainer')
    assert.equal(wheels.children.length, 4)
    for(let i = 0; i < 4; i++)
    {
        const { container, mirrored } = instantiateVehicleWheel(wheels, i)
        const tire = container.getObjectsByProperty('isMesh', true).find(mesh => mesh.material.name === 'tire')
        container.updateMatrixWorld(true)
        assert.ok(tire)
        const b = new Box3().setFromObject(tire, true)
        assert.equal(mirrored, false)
        assert.ok(Math.abs(b.getSize(new Vector3()).y / 2 - visionGt.fit.radius) < .008, `wheel ${i} radius ${b.getSize(new Vector3()).y / 2}, center ${b.getCenter(new Vector3()).y}`)
        assert.ok(Math.abs(b.getCenter(new Vector3()).y) < .008)
    }
    assert.ok(raceLeaderboardPacket({
        track: 'circuit-main', car: visionGt.id, circuitResetTime: 1982688000000, circuitLeaderboard: []
    }))
})
