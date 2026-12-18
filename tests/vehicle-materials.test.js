import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { updateVehicleMaterials } from '../sources/Game/Materials/vehicleMaterials.js'

function loadFactoryPaint(path)
{
    const glb = readFileSync(new URL(path, import.meta.url))
    assert.equal(glb.toString('utf8', 0, 4), 'glTF')
    const jsonEnd = 20 + glb.readUInt32LE(12)
    const { materials } = JSON.parse(glb.toString('utf8', 20, jsonEnd))
    const { name, pbrMetallicRoughness: { baseColorFactor, baseColorTexture } } =
        materials.find(material => material.name === 'CarPaint')
    return new MeshStandardMaterial({
        name,
        color: new Color(...(baseColorFactor ?? [1, 1, 1]).slice(0, 3)),
        map: baseColorTexture ? new Texture() : null
    })
}

test('using Ultra then YU7 or the reverse preserves the audited GLB paint despite identical authored names', () =>
{
    const ultra = loadFactoryPaint('../local-assets/xiaomi-su7-ultra.glb')
    const yu7 = loadFactoryPaint('../local-assets/yu7/xiaomi-yu7-2025.glb.00')
    assert.equal(ultra.name, yu7.name)
    assert.ok(ultra.map)
    assert.equal(yu7.map, null)
    assert.ok(yu7.color.g > .25 && yu7.color.r < .05 && yu7.color.b < .1)

    for(const [first, second] of [[ultra, yu7], [yu7, ultra]])
    {
        const cache = new WeakMap()
        let conversions = 0
        const paintCar = source =>
        {
            const car = new Group()
            car.add(new Mesh(new BoxGeometry(), source), new Mesh(new BoxGeometry(), source))
            updateVehicleMaterials(car, cache, material => { conversions++; return material.clone() })
            assert.equal(car.children[0].material, car.children[1].material)
            return car.children[0].material
        }
        const firstPaint = paintCar(first)
        const secondPaint = paintCar(second)
        assert.notEqual(firstPaint, secondPaint)
        assert.equal(firstPaint.map, first.map)
        assert.equal(secondPaint.map, second.map)
        assert.ok(firstPaint.color.equals(first.color) && secondPaint.color.equals(second.color))
        assert.equal(paintCar(first), firstPaint)
        assert.equal(conversions, 2)
    }
})
