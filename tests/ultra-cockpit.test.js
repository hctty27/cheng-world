import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Mesh, Vector3 } from 'three/webgpu'
import { ultraSteeringAxis, ultraSteeringCenter } from '../sources/Game/Vehicles/UltraSteering.js'
import { UltraCockpit, ultraSpeedKmh, ultraWheelAngle } from '../sources/Game/Vehicles/UltraCockpit.js'

test('Ultra steering responds in both directions, recenters, and tolerates missing telemetry', () =>
{
    const left = ultraWheelAngle(0, .5, 1 / 60)
    const right = ultraWheelAngle(0, -.5, 1 / 60)
    assert.ok(left > 0 && left < 2.2)
    assert.equal(left, -right)
    const up = new Vector3(ultraSteeringAxis.y, -ultraSteeringAxis.x, 0)
    assert.ok(up.clone().applyAxisAngle(ultraSteeringAxis, left).z < 0, 'top of wheel goes left with positive steering')
    assert.ok(up.clone().applyAxisAngle(ultraSteeringAxis, right).z > 0, 'top of wheel goes right with negative steering')
    assert.ok(ultraWheelAngle(left, 0, 1 / 60) < left)
    assert.ok(ultraWheelAngle(left, NaN, 1 / 60) < left)
    assert.equal(ultraSpeedKmh(20), 72)
    assert.equal(ultraSpeedKmh(-10), 36)
    assert.equal(ultraSpeedKmh(NaN), 0)
})

test('Ultra rotates the original wheel, paints live map/speed and restores the rig on exit', t =>
{
    const previousImage = globalThis.Image
    const previousDocument = globalThis.document
    t.after(() => { globalThis.Image = previousImage; globalThis.document = previousDocument })
    const paint = []
    globalThis.Image = class { complete = true; naturalWidth = 512 }
    globalThis.document = {
        createElement() {
            return { getContext: () => new Proxy({}, { get: (o, k) => o[k] ?? ((...args) => paint.push([k, ...args])) }) }
        }
    }

    const chassis = new Group(), factoryMount = new Group(), wheel = new Mesh()
    factoryMount.position.set(...ultraSteeringCenter)
    chassis.add(factoryMount)
    factoryMount.add(wheel)
    const pivotOrigin = wheel.getWorldPosition(new Vector3())
    const cockpit = new UltraCockpit(chassis, wheel)
    const game = {
        map: { textureUrl: 'map.png', worldToMap: p => ({ x: p.x / 100, y: p.z / 100 }) },
        physicalVehicle: { position: new Vector3(5, 0, 10) },
        terrain: { size: 100 }, ticker: { elapsed: 1, delta: 1 / 60 },
        respawns: { items: new Map() }, i18n: { language: 'zh-CN' }
    }
    cockpit.update(game, 0, .4, 20)
    assert.equal(wheel.parent, cockpit.pivot)
    assert.ok(cockpit.pivot.quaternion.angleTo(new Group().quaternion) > .02)
    assert.ok(wheel.getWorldPosition(new Vector3()).distanceTo(pivotOrigin) < 1e-10)
    assert.ok(cockpit.mapScreen.mesh.visible && cockpit.cluster.mesh.visible)
    assert.ok(paint.some(([type, value]) => type === 'fillText' && value === '72'))
    assert.ok(paint.some(([type]) => type === 'drawImage'))

    const mapVersion = cockpit.mapScreen.texture.version
    game.physicalVehicle.position.x += 1
    game.ticker.elapsed += .1
    cockpit.update(game, .12, -.4, 13)
    assert.ok(cockpit.mapScreen.texture.version > mapVersion)
    assert.ok(paint.some(([type, value]) => type === 'fillText' && value === '47'))
    cockpit.active = false
    assert.equal(cockpit.wheelAngle, 0)
    assert.ok(!cockpit.mapScreen.mesh.visible && !cockpit.cluster.mesh.visible)
    cockpit.dispose()
    assert.equal(wheel.parent, factoryMount)
    assert.equal(chassis.getObjectByName('ultraCenterMap'), undefined)
})

test('The uploaded Ultra contains the actual steering and dashboard geometry', () =>
{
    const file = readFileSync(new URL('../local-assets/xiaomi-su7-ultra.glb', import.meta.url))
    const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)))
    assert.equal(gltf.nodes.filter(node => /carInternal_SteeringWheel.*SW_Texture/i.test(node.name) && Number.isInteger(node.mesh)).length, 1)
    assert.ok(gltf.nodes.some(node => /Dash_Texture/i.test(node.name) && Number.isInteger(node.mesh)))
})
