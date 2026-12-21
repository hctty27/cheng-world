import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Texture } from 'three'
import { bindVehicleModelLamps, vehicleLightLevels } from '../sources/Game/Vehicles/VehicleModelLamps.js'

test('Daytime running strips are off; braking lights the entire rear independently of night', () =>
{
    assert.deepEqual(vehicleLightLevels(false, false), { front: 0, rear: 0 })
    assert.deepEqual(vehicleLightLevels(true, false), { front: 1.35, rear: .58 })
    assert.deepEqual(vehicleLightLevels(false, true), { front: 0, rear: 1.35 })
    assert.deepEqual(vehicleLightLevels(true, true), { front: 1.35, rear: 1.35 })
})


for(const [id, front, rear] of [
    ['xiaomi-su7-ultra', 'XiaomicarLight_bulb_carLight_bulb_Details', 'XiaomicarLight_bulb_2_carLight_bulb_Details'],
    ['xiaomi-su7-pro-wing', 'SM_FrontKit_MAT_Lights_216', 'SM_RearKit_MAT_Lights_216'],
    ['xiaomi-yu7-2025', 'Yu7carLight_bulb_1_carLight_bulb_1_CAR_L', 'Yu7carLight_bulb_2_carLight_bulb_2_CAR_L']
])
test(`${id} changes only the original bulb meshes, without adding geometry`, () =>
{
    const chassis = new Group()
    const geometry = new BoxGeometry()
    const source = new MeshBasicMaterial({ map: new Texture() })
    const createMesh = name => {
        const mesh = new Mesh(geometry, source)
        mesh.name = name
        chassis.add(mesh)
        return mesh
    }
    const [headlamp, taillamp, high, paint] = [front, rear, 'highBrakeLamp', 'bodyPainted'].map(createMesh)
    const generated = []
    const lights = bindVehicleModelLamps(chassis, id, options => {
        assert.ok(options.emissionNode.isNode)
        const material = new MeshBasicMaterial()
        generated.push(material)
        return material
    })
    assert.equal(generated.length, 2)
    assert.deepEqual(chassis.children, [headlamp, taillamp, high, paint])
    assert.equal(headlamp.geometry, geometry)
    assert.equal(taillamp.geometry, geometry)
    assert.equal(high.material, source)
    assert.equal(paint.material, source)
    assert.notEqual(headlamp.material, source)
    assert.notEqual(taillamp.material, source)
    lights.update(false, true)
    lights.update(true, false)
    lights.update(false, false)
    lights.dispose()
    assert.equal(headlamp.material, source)
    assert.equal(taillamp.material, source)
})

test('Ultra brake is visibly stronger than its running light, even in daylight', () =>
{
    const id = 'xiaomi-su7-ultra'
    assert.deepEqual(vehicleLightLevels(false, false, id), { front: 0, rear: 0 })
    const night = vehicleLightLevels(true, false, id)
    const brake = vehicleLightLevels(true, true, id)
    assert.ok(brake.rear > 3 * night.rear)
    assert.equal(brake.rear, vehicleLightLevels(false, true, id).rear)
    assert.equal(brake.front, night.front)
})
