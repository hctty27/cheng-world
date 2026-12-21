import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { bindVehicleBrakeLamps, findVehicleBrakeLamps } from '../sources/Game/Vehicles/BrakeLamps.js'

const ultra = 'XiaomicarLight_bulb_carLight_bulb_blinn25_Details_0'
const yu7 = 'Yu7carLight_bulb_2_carLight_bulb_2_blinn25_CAR_L_0'
const pro = 'untitledSM_RearKit_0000_MAT_Lights_216_0'
const reverse = 'Yu7carLight_backbulb_carLight_backbulb_blinn25_CAR_L_0'

test('Selects the original lamp meshes for each vehicle without touching reverse lamps', () =>
{
    const chassis = new Group()
    for(const name of [ultra, yu7, pro, reverse])
    {
        const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: new Texture() }))
        mesh.name = name
        chassis.add(mesh)
    }
    for(const [model, lamps] of [
        ['xiaomi-su7-ultra', [ultra]],
        ['xiaomi-yu7-2025', [yu7]], ['xiaomi-su7-pro-wing', [pro]], ['unknown', []]
    ]) assert.deepEqual(findVehicleBrakeLamps(chassis, model).map(m => m.name), lamps)
    assert.equal(bindVehicleBrakeLamps(chassis, 'unknown'), null)
})

test('Creates and disposes unique lamp materials without changing shared material or the reverse lamp', () =>
{
    const source = new MeshStandardMaterial({ map: new Texture() })
    const chassis = new Group()
    const brake = new Mesh(new BoxGeometry(), source)
    brake.name = yu7
    const reverseLamp = new Mesh(new BoxGeometry(), source)
    reverseLamp.name = reverse
    chassis.add(brake, reverseLamp)
    let disposed = 0
    const uniforms = new Set()
    const binding = bindVehicleBrakeLamps(chassis, 'xiaomi-yu7-2025', options => {
        assert.ok(options.emissionNode?.isNode)
        options.emissionNode.traverse(node => {
            if(node.isUniformNode && typeof node.value === 'number') uniforms.add(node)
        })
        return { dispose: () => disposed++ }
    })
    const levels = () => [...uniforms].map(node => node.value).sort((a, b) => a - b)
    binding.update(false, false)
    assert.deepEqual(levels(), [0, 0])
    binding.update(true, false)
    assert.deepEqual(levels(), [0, 1])
    binding.update(false, true)
    assert.deepEqual(levels(), [0, .77])
    binding.update(true, true)
    assert.deepEqual(levels(), [.77, 1])
    binding.update(false, true)
    assert.deepEqual(levels(), [0, .77])
    assert.notEqual(brake.material, source)
    assert.equal(reverseLamp.material, source)
    binding.dispose()
    assert.equal(disposed, 1)
})
