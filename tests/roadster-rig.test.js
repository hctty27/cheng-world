import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import { Box3, BufferGeometry, BufferAttribute, Group, Matrix4, Mesh, PropertyBinding, Vector3 } from 'three'
import { rigRoadster } from '../sources/Game/Vehicles/rigRoadster.js'
import { instantiateVehicleWheel } from '../sources/Game/Vehicles/vehicleWheel.js'
import { teslaRoadster } from '../sources/data/vehicles.js'
import { raceLeaderboardPacket } from '../sources/Game/Racing/RaceLeaderboardClient.js'

test('The compressed and credited Roadster supplies all four centered rotating wheels', async () =>
{
    const bytes = readFileSync(new URL('../local-assets/tesla-roadster-2020.glb', import.meta.url))
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.match(gltf.asset.extras.license, /CC-BY-4.0/)
    assert.match(gltf.asset.extras.author, /metarex\.4d/)
    assert.ok(bytes.length < 4 * 1024 * 1024)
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
            part.add(new Mesh(geo))
        }
        for(const child of node.listChildren()) copy(child, part)
    }
    for(const node of doc.getRoot().getDefaultScene().listChildren()) copy(node, scene)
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
