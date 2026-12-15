import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, PerspectiveCamera, Vector3 } from 'three/webgpu'
import { DrivingView } from '../sources/Game/Vehicles/DrivingView.js'
import { su7, classic } from '../sources/data/vehicles.js'

function fixture(t)
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const prefs = new Map()
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: k => prefs.get(k), setItem: (k, v) => prefs.set(k, v) }
    })
    t.after(() => previous ? Object.defineProperty(globalThis, 'localStorage', previous) : delete globalThis.localStorage)
    const element = { addEventListener() {}, setAttribute() {}, querySelector: () => ({}) }
    const chassis = new Group()
    const view = {
        camera: new PerspectiveCamera(25, 1.77, 0.1, 200), defaultCamera: new PerspectiveCamera(25),
        cinematic: { active: false, progress: 0 }, speedLines: { mesh: {} }, focusPoint: {}
    }
    const game = {
        domElement: { querySelector: () => element },
        inputs: {
            addActions() {}, events: { on() {} }, filters: new Set(['wandering']),
            pointer: {}, gamepad: { joysticks: { right: { active: false } } }
        },
        rendering: { cheapDOFPass: { amount: {} } },
        i18n: { t: k => k, bind() {}, events: { on() {} } },
        vehicles: { current: su7 },
        ticker: { delta: 1 / 60 }, reveal: { step: 1 },
        world: { visualVehicle: { parts: { chassis }, wheels: { steering: 0 } } },
        physicalVehicle: {
            forward: new Vector3(1, 0, 0), position: new Vector3(0, 1, 0),
            chassis: { physical: { body: {} } }
        },
        RAPIER: { Ray: class {}, QueryFilterFlags: { EXCLUDE_SENSORS: 8 } },
        physics: { world: { castRay: () => null } }
    }
    const driving = new DrivingView(game)
    t.after(() => clearTimeout(driving.timeout))
    return { game, view, driving, chassis, prefs, update: () => driving.update(view, true) }
}

test('Cockpit asset contains a separate steering wheel and compressed interior', () =>
{
    const data = readFileSync(new URL('../static/vehicle/su7-cockpit.glb', import.meta.url))
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
    assert.equal(gltf.scenes.length, 1)
    assert.ok(gltf.nodes.find(n => n.name === 'steeringWheel').translation)
    assert.ok(gltf.extensionsRequired.includes('KHR_draco_mesh_compression'))
})

test('Chase looks along the car, retracts behind an obstacle and restores overhead projection', t =>
{
    const { driving, view, game, update } = fixture(t)
    assert.equal(driving.mode, 'overhead')
    driving.set('chase')
    update()
    assert.ok(view.camera.position.x < -5)
    assert.ok(view.camera.getWorldDirection(new Vector3()).x > 0.8)
    game.physics.world.castRay = () => ({ timeOfImpact: 3 })
    update()
    assert.ok(view.camera.position.x > -3)
    assert.equal(new DrivingView(game).mode, 'chase')
    driving.set('overhead')
    update()
    assert.equal(view.camera.fov, 25)
    assert.equal(view.camera.near, 0.1)
    assert.ok(view.speedLines.mesh.visible)
})

test('Driver view suspends for cinematics and shows the correct vehicle after switching', t =>
{
    const { driving, game, view, chassis, update } = fixture(t)
    const cockpit = { root: new Group(), update() {} }
    driving.cockpit = cockpit
    driving.set('driver')
    update()
    assert.ok(cockpit.root.visible && !chassis.visible)
    view.cinematic.active = true
    update()
    assert.ok(!cockpit.root.visible && chassis.visible)
    view.cinematic.active = false
    game.vehicles.current = classic
    update()
    assert.ok(!cockpit.root.visible && !chassis.visible)
    driving.set('overhead')
    update()
    assert.ok(chassis.visible)
})

test('Only the SU7 driver requests a cockpit, once, and failure permits retry', async t =>
{
    const { driving, game, update, chassis } = fixture(t)
    t.mock.method(console, 'warn', () => {})
    let requests = 0
    game.resourcesLoader = { cache: new Map(), load: async () => { requests++; throw Error('offline') } }
    driving.set('chase')
    update()
    assert.equal(requests, 0)
    driving.set('driver')
    update()
    update()
    assert.equal(requests, 1)
    await Promise.resolve()
    update()
    assert.equal(driving.mode, 'chase')
    assert.ok(chassis.visible)
    driving.set('driver')
    update()
    assert.equal(requests, 2)
    driving.set('overhead')
    await Promise.resolve()
    assert.equal(driving.mode, 'overhead')
})
