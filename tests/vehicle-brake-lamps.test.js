import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Box3, Group, MeshBasicMaterial } from 'three'
import { bindVehicleLightStrips, vehicleLightLevels } from '../sources/Game/Vehicles/VehicleLightStrips.js'

test('Daytime running strips are off; braking lights the entire rear independently of night', () =>
{
    assert.deepEqual(vehicleLightLevels(false, false), { front: 0, rear: 0 })
    assert.deepEqual(vehicleLightLevels(true, false), { front: 1.35, rear: .58 })
    assert.deepEqual(vehicleLightLevels(false, true), { front: 0, rear: 1.35 })
    assert.deepEqual(vehicleLightLevels(true, true), { front: 1.35, rear: 1.35 })
})

for(const id of ['xiaomi-su7-ultra', 'xiaomi-su7-pro-wing', 'xiaomi-yu7-2025'])
test(`${id} has one continuous light strip per end and no high-mounted brake lamp`, () =>
{
    const body = new Group()
    const lights = bindVehicleLightStrips(body, id, () => new MeshBasicMaterial())
    const front = body.getObjectByName('frontLightStrip')
    const rear = body.getObjectByName('rearLightStrip')
    for(const strip of [front, rear])
    {
        const box = new Box3().setFromObject(strip)
        assert.ok(box.min.z < -.49 && box.max.z > .49)
        assert.ok(Array.from(strip.geometry.index.array).includes(24)) // connected across the center
        assert.equal(strip.visible, false)
    }
    assert.ok(new Box3().setFromObject(front).min.x > 1.30)
    assert.ok(new Box3().setFromObject(rear).max.x < -1.40)
    lights.update(false, true)
    assert.equal(front.visible && rear.visible, true)
    lights.update(true, false)
    assert.equal(front.visible, false)
    assert.equal(rear.visible, true)
    lights.update(false, false)
    assert.equal(rear.visible, false)
    assert.equal(body.getObjectByName('highBrakeLamp'), undefined)
    lights.dispose()
    assert.equal(body.children.length, 0)
})
