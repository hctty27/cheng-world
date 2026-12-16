import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, PerspectiveCamera, Vector3 } from 'three/webgpu'
import { DrivingView } from '../sources/Game/Vehicles/DrivingView.js'
import { guidePoint, reverseEngaged, parkingVisible, ReverseView } from '../sources/Game/Vehicles/ReverseView.js'
import { Cockpit } from '../sources/Game/Vehicles/Cockpit.js'
import { CockpitMap } from '../sources/Game/Vehicles/CockpitMap.js'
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
            renderPose: { forward: new Vector3(1, 0, 0), position: new Vector3(0, 1, 0) },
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
    const cockpit = Object.assign(Object.create(Cockpit.prototype), { root: new Group(), inset: {}, update() {} })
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

test('Braking from speed and rolling backwards without reverse input do not engage the camera', () =>
{
    assert.equal(reverseEngaged(false, -1, 8), false)
    assert.equal(reverseEngaged(false, -1, 0.3), true)
    assert.equal(reverseEngaged(false, 0, -2), false)
    assert.equal(reverseEngaged(true, 0, -2), true)
    assert.equal(reverseEngaged(true, 0, -0.1), false)
    assert.equal(reverseEngaged(true, 1, -2), true)
    assert.equal(reverseEngaged(true, 1, -0.1), false)
})

test('Parking keeps the cockpit and forward camera and clears on exit', t =>
{
    const { game, driving, update, view, chassis, prefs } = fixture(t)
    game.ticker.elapsed = 1
    game.player = { accelerating: 0 }
    const visible = []
    driving.rear = { show: state => visible.push(state) }
    driving.cockpit = Object.assign(Object.create(Cockpit.prototype), { root: new Group(), inset: {}, update() {} })
    driving.set('driver')
    update()
    const position = view.camera.position.clone()
    const rotation = view.camera.quaternion.clone()
    game.player.accelerating = -1
    update()
    assert.ok(driving.reversing && driving.parking)
    assert.ok(driving.cockpit.root.visible && !chassis.visible)
    assert.deepEqual(view.camera.position, position)
    assert.ok(view.camera.quaternion.equals(rotation))
    assert.equal(view.camera.fov, 64)
    assert.equal(prefs.get('cheng-world.view'), 'driver')
    game.player.accelerating = 1
    game.physicalVehicle.forwardSpeed = 1
    update()
    assert.ok(!driving.reversing && driving.parking)
    game.physicalVehicle.forwardSpeed = 3
    update()
    assert.ok(!driving.parking)
    game.physicalVehicle.forwardSpeed = 0
    game.player.accelerating = -1
    update()
    driving.set('overhead')
    update()
    assert.deepEqual(visible, [true, false, true, false])
    assert.equal(view.camera.fov, 25)
    assert.ok(chassis.visible)
})

test('Parking holds through brief stops and slow manoeuvres only', () =>
{
    assert.equal(parkingVisible(false, false, -1, 0), false)
    assert.equal(parkingVisible(false, true, 0, Infinity), true)
    assert.equal(parkingVisible(true, false, 0, 2.9), true)
    assert.equal(parkingVisible(true, false, 0, 3), false)
    assert.equal(parkingVisible(true, false, 2, 9), true)
    assert.equal(parkingVisible(true, false, 10 / 3.6, 0), false)
})

test('Parking guides converge in perspective and bend with steering', () =>
{
    const point = (z, side, curvature = 0) => guidePoint(z, side, curvature, 0.63, 310)
    const left = point(1, -1), right = point(1, 1), far = point(3.8, 1)
    assert.equal(left[0], -right[0])
    assert.ok(far[0] < right[0] && far[1] < right[1])
    assert.ok(point(3, 0, -0.2)[0] < 0)
    assert.ok(point(3, 0, 0.2)[0] > 0)
})

test('Longitudinal camera motion is bounded, resettable, and respects reduced motion', t =>
{
    const { driving } = fixture(t)
    driving.updateInertia(0, 1 / 60, true)
    driving.updateInertia(30, 1 / 60, false)
    assert.ok(driving.inertia > 0 && driving.inertia < 1)
    driving.updateInertia(0, 1 / 60, false)
    assert.ok(driving.inertia < 0)
    driving.updateInertia(30, 1 / 60, true)
    assert.equal(driving.inertia, 0)
    driving.reducedMotion = { matches: true }
    driving.updateInertia(0, 1 / 60, false)
    assert.equal(driving.inertia, 0)
})

test('Dashboard uses world coordinates, throttles draws, and refreshes stationary day/night changes', t =>
{
    const previous = globalThis.Image
    globalThis.Image = class { complete = true; naturalWidth = 1024 }
    t.after(() => previous ? globalThis.Image = previous : delete globalThis.Image)
    const draws = []
    const ctx = new Proxy({ drawImage: (...args) => draws.push(args) }, {
        get: (obj, key) => obj[key] ?? (() => {})
    })
    const map = new CockpitMap({ ctx, texture: {} })
    const game = {
        map: { textureUrl: 'day', worldToMap: p => ({ x: p.x / 192 + 0.5, y: p.z / 192 + 0.5 }) },
        physicalVehicle: { position: { x: 12, z: -8 } }, terrain: { size: 192 },
        ticker: { elapsed: 1 }, i18n: { language: 'en' }, respawns: { items: new Map() }
    }
    map.update(game, 0)
    assert.deepEqual(draws[0].slice(1), [-1080, -880, 1920, 1920])
    map.update(game, 1)
    game.ticker.elapsed = 2
    map.update(game, 0)
    assert.equal(draws.length, 1)
    game.map.textureUrl = 'night'
    game.ticker.elapsed = 3
    map.update(game, 0)
    assert.equal(draws[1][0].src, 'night')
    game.ticker.elapsed = 4
    game.physicalVehicle.position.x++
    map.update(game, 0)
    assert.equal(draws[2][1], -1090)
})

test('Auxiliary cameras restore the main render target and cockpit even on a GPU error', async () =>
{
    const cockpit = { root: { visible: true } }
    const chassis = { visible: false }
    let target = 'main'
    const renderer = { getRenderTarget: () => target, setRenderTarget: value => { target = value } }
    const view = Object.assign(Object.create(ReverseView.prototype), {
        game: { rendering: { renderer }, world: { visualVehicle: { parts: { chassis } } } },
        rear: { capture() {
            target = 'rear'
            assert.equal(cockpit.root.visible, false)
            assert.equal(chassis.visible, false)
        } },
        top: { capture() {
            assert.equal(chassis.visible, true)
            throw Error('GPU failure')
        } }
    })
    await assert.rejects(view.capture({ cockpit, low: false }), /GPU failure/)
    assert.equal(target, 'main')
    assert.equal(cockpit.root.visible, true)
    assert.equal(chassis.visible, false)
    await view.capture({ cockpit, low: true })
    assert.equal(target, 'main')
})
