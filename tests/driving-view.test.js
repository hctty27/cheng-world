import test from 'node:test'
import '../sources/threejs-override.js'
import assert from 'node:assert/strict'
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Quaternion, Vector3, Euler } from 'three/webgpu'
import { reverseEngaged, DrivingView } from '../sources/Game/Vehicles/DrivingView.js'
import { CockpitMap } from '../sources/Game/Vehicles/CockpitMap.js'
import { su7Ultra, yu7 } from '../sources/data/vehicles.js'
import { rigSu7Ultra, ultraCabinParts } from '../sources/Game/Vehicles/rigSu7Ultra.js'
import { yu7CabinParts } from '../sources/Game/Vehicles/rigYu7.js'

function fixture(t, liveInstruments = false)
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const prefs = new Map()
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: k => prefs.get(k), setItem: (k, v) => prefs.set(k, v) }
    })
    t.after(() => previous ? Object.defineProperty(globalThis, 'localStorage', previous) : delete globalThis.localStorage)
    const actions = {}
    const element = { addEventListener(type, listener) { this[type] = listener }, setAttribute() {}, querySelector: () => ({}) }
    const chassis = new Group()
    const view = {
        camera: new PerspectiveCamera(25, 1.77, 0.1, 200), defaultCamera: new PerspectiveCamera(25),
        cinematic: { active: false, progress: 0 }, speedLines: { mesh: {} }, focusPoint: {}
    }
    const game = {
        domElement: { querySelector: () => element },
        inputs: {
            addActions() {}, events: { on(name, listener) { actions[name] = listener } }, filters: new Set(['wandering']),
            pointer: {}, gamepad: { joysticks: { right: { active: false } } }
        },
        rendering: { cheapDOFPass: { amount: {} } },
        i18n: { t: k => k, bind() {}, events: { on() {} } },
        vehicles: { current: su7Ultra },
        ticker: { delta: 1 / 60 }, reveal: { step: 1 },
        visualVehicle: { parts: { chassis }, wheels: { steering: 0 } },
        physicalVehicle: {
            renderPose: { forward: new Vector3(1, 0, 0), position: new Vector3(0, 1, 0) },
            chassis: { physical: { body: {} } }
        },
        RAPIER: { Ray: class {}, QueryFilterFlags: { EXCLUDE_SENSORS: 8 } },
        physics: { world: { castRay: () => null } }
    }
    const driving = new DrivingView(game)
    if(!liveInstruments) driving.updateUltraCockpit = () => {}
    t.after(() => clearTimeout(driving.timeout))
    return { game, view, driving, chassis, prefs, actions, element, update: () => driving.update(view, true) }
}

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

test('Keyboard and touch cycle through both chase views and keep overhead accessible', t =>
{
    const { driving, game, actions, element, prefs } = fixture(t)
    actions.drivingView({ trigger: 'start' })
    assert.equal(driving.mode, 'driver')
    element.click()
    assert.equal(driving.mode, 'chase')
    assert.match(element.title, /view.chaseFar/)
    actions.drivingView({ trigger: 'end' })
    assert.equal(driving.mode, 'chase')
    actions.drivingView({ trigger: 'start' })
    assert.equal(driving.mode, 'chaseFar')
    assert.equal(new DrivingView(game).mode, 'chaseFar')

    // Podium selection must not overwrite the player's saved camera.
    driving.set('overhead', false)
    assert.equal(driving.mode, 'overhead')
    assert.equal(prefs.get('cheng-world.view'), 'chaseFar')
})

for(const aspect of [1.77, 0.55])
test('Near and far use the same lens, interpolate gently and avoid obstructions at aspect ' + aspect, t =>
{
    const { driving, game, view, update } = fixture(t)
    const camera = view.camera
    camera.aspect = aspect
    driving.set('chase')
    update()
    const near = camera.position.clone()
    const fov = camera.fov
    driving.set('chaseFar')
    update()
    const first = camera.position.distanceTo(near)
    assert.ok(first > 0 && first < 0.35)
    for(let frame = 0; frame < 90; frame++) update()
    const far = camera.position.clone()
    assert.ok(far.x < near.x * 1.31)
    assert.ok(far.y > near.y + 0.55)
    assert.equal(camera.fov, fov)

    game.physics.world.castRay = () => ({ timeOfImpact: 3 })
    update()
    assert.ok(camera.position.x > -3)
    game.physics.world.castRay = () => null
    driving.set('chase')
    for(let frame = 0; frame < 120; frame++) update()
    assert.ok(camera.position.distanceTo(near) < 0.01)
    assert.equal(camera.fov, fov)
})

test('Reduced motion skips the near/far framing animation', t =>
{
    const { driving, view, update } = fixture(t)
    driving.reducedMotion = { matches: true }
    driving.set('chase')
    update()
    const near = view.camera.position.x
    driving.set('chaseFar')
    update()
    assert.ok(Math.abs(view.camera.position.x / near - 1.32) < 0.001)
})

test('Braking from speed and rolling backwards without reverse input do not select R', () =>
{
    assert.equal(reverseEngaged(false, -1, 8), false)
    assert.equal(reverseEngaged(false, -1, 0.3), true)
    assert.equal(reverseEngaged(false, 0, -2), false)
    assert.equal(reverseEngaged(true, 0, -2), true)
    assert.equal(reverseEngaged(true, 0, -0.1), false)
    assert.equal(reverseEngaged(true, 1, -2), true)
    assert.equal(reverseEngaged(true, 1, -0.1), false)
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

test('Dashboard uses world coordinates, throttles draws, and refreshes stationary day/night changes', () =>
{
    const artwork = new Map(['day', 'night'].map(src => [src, { src }]))
    const draws = []
    const ctx = new Proxy({ drawImage: (...args) => draws.push(args) }, {
        get: (obj, key) => obj[key] ?? (() => {})
    })
    const map = new CockpitMap({ ctx, texture: {} })
    const game = {
        map: { textureUrl: 'day', artwork, worldToMap: p => ({ x: p.x / 192 + 0.5, y: p.z / 192 + 0.5 }) },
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

test('SU7 entry orbits from the actual camera to the seat without jumping through the glass', t =>
{
    const { driving, game, view, update, chassis } = fixture(t)
    game.view = view
    let time = 0
    t.mock.method(performance, 'now', () => time)
    const camera = view.camera
    camera.position.set(12, 14, 12)
    camera.lookAt(game.physicalVehicle.renderPose.position)
    const start = camera.position.clone()
    const direction = camera.quaternion.clone()
    driving.set('driver')
    driving.beginEntry()
    update()
    assert.ok(camera.position.distanceTo(start) < 1e-6)
    assert.ok(camera.quaternion.angleTo(direction) < 1e-6)
    assert.ok(chassis.visible)
    let last = Infinity
    let crossed = false
    for(time = 10; time < 1550; time += 10)
    {
        const previous = camera.position.clone()
        const fov = camera.fov
        update()
        const entry = driving.entry
        assert.ok(entry.radius < last)
        last = entry.radius
        assert.ok(Math.abs(camera.fov - fov) < 1)
        if(crossed)
        {
            assert.ok(chassis.visible)
            assert.ok(camera.position.distanceTo(previous) < 0.2)
        }
        if(entry.radius < 1.85) crossed = entry.inside = true
    }
    assert.ok(crossed)
    update()
    assert.equal(driving.entry, null)
    const seat = camera.position.clone()
    update()
    assert.ok(camera.position.distanceTo(seat) < 1e-6)
})

test('entry cancellation removes the glass overlay and respects reduced motion', t =>
{
    const { driving, game, view, update, chassis } = fixture(t)
    game.view = view
    driving.set('driver')
    driving.beginEntry()
    let removed = false
    driving.entry.layer = { remove() { removed = true } }
    driving.set('overhead')
    update()
    assert.ok(removed && chassis.visible)
    driving.set('driver')
    driving.reducedMotion = { matches: true }
    driving.beginEntry()
    assert.equal(driving.entry, null)
})

for(const aspect of [1.78, 0.55])
for(const mode of ['chase', 'chaseFar'])
test(mode + ' entry keeps the car framed and joins normal follow at aspect ' + aspect, t =>
{
    const { driving, game, view, chassis, update } = fixture(t)
    game.view = view
    const camera = view.camera
    camera.aspect = aspect
    camera.position.set(13, 15, 13)
    camera.lookAt(game.physicalVehicle.renderPose.position)
    const start = camera.position.clone()
    const rotation = camera.quaternion.clone()
    let time = 0
    t.mock.method(performance, 'now', () => time)
    driving.set(mode)
    driving.beginEntry()
    update()
    assert.ok(camera.position.distanceTo(start) < 1e-6)
    assert.ok(camera.quaternion.angleTo(rotation) < 1e-6)
    let span = driving.distance * Math.tan(camera.fov * Math.PI / 360)
    const finalFov = 56 + Math.max(0, Math.min(22, (1.35 - aspect) * 20))
    const far = mode === 'chaseFar'
    const finalDistance = Math.hypot((5.6 + Math.max(0, 1 - aspect) * 2) * (far ? 1.32 : 1), far ? 3.15 : 2.55)
    const finalSpan = finalDistance * Math.tan(finalFov * Math.PI / 360)
    const trend = Math.sign(finalSpan - span)
    for(time = 10; time <= 1250; time += 10)
    {
        const previous = camera.position.clone()
        game.physicalVehicle.renderPose.position.x += 0.02
        update()
        assert.ok(camera.position.distanceTo(previous) < 1.5)
        const width = driving.distance * Math.tan(camera.fov * Math.PI / 360)
        assert.ok(trend * (width - span) >= -1e-6)
        assert.ok(trend * (finalSpan - width) >= -1e-6)
        span = width
        assert.ok(chassis.visible && !driving.cockpit)
    }
    assert.equal(driving.entry, null)
    const end = camera.position.clone()
    const endRotation = camera.quaternion.clone()
    update()
    assert.ok(end.distanceTo(camera.position) < 1e-6)
    assert.ok(endRotation.angleTo(camera.quaternion) < 1e-6)
})

test('chase orbit ignores passing props, retains follow collision and cancels on switch', t =>
{
    const { driving, game, view, update } = fixture(t)
    game.view = view
    view.camera.position.set(10, 15, 10)
    view.camera.lookAt(game.physicalVehicle.renderPose.position)
    driving.set('chase')
    driving.beginEntry()
    update()
    const startDistance = driving.distance
    game.physics.world.castRay = () => ({ timeOfImpact: 3 })
    update()
    assert.ok(Math.abs(driving.distance - startDistance) < 0.01)
    assert.equal(driving.followDistance, 2.75)
    driving.set('overhead')
    update()
    assert.equal(driving.entry, null)
    assert.equal(view.camera.fov, view.defaultCamera.fov)
    driving.beginEntry()
    assert.equal(driving.entry, null)
})

test('a stalled frame cannot skip the windshield transition', t =>
{
    const { driving, game, view, update } = fixture(t)
    game.view = view
    game.ticker.elapsed = 10
    view.camera.position.set(13, 15, 13)
    view.camera.lookAt(game.physicalVehicle.renderPose.position)
    driving.set('driver')
    driving.beginEntry()
    for(let i = 0; i < 20; i++)
    {
        game.ticker.elapsed += 0.09
        update()
    }
    assert.ok(Math.abs(driving.entry.elapsed - 20000 / 30) < 0.001)
})

test('Driver view follows full chassis pitch, roll and upside-down flips while chase stays level', t =>
{
    const { driving, game, view, update } = fixture(t)
    driving.set('driver')

    const setAttitude = q =>
    {
        game.physicalVehicle.renderPose.quaternion = q.clone()
        game.physicalVehicle.renderPose.forward.set(1, 0, 0).applyQuaternion(q)
    }

    // Climb a steep slope (nose up around car local +Z).
    setAttitude(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.5))
    update()
    const uphillDir = view.camera.getWorldDirection(new Vector3())
    assert.ok(uphillDir.x > 0.8 && uphillDir.y > 0.35)

    // Roll right by 45 degrees (around car local +X).
    setAttitude(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 4))
    update()
    const rolledUp = new Vector3(0, 1, 0).applyQuaternion(view.camera.quaternion)
    assert.ok(rolledUp.y > 0.65 && rolledUp.z > 0.65)
    assert.ok(view.camera.position.y > 1.03) // left-hand seat lifts while rolling right

    // Flip completely upside down (180 degrees around car local +X).
    setAttitude(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI))
    update()
    const invertedUp = new Vector3(0, 1, 0).applyQuaternion(view.camera.quaternion)
    const invertedDir = view.camera.getWorldDirection(new Vector3())
    assert.ok(invertedUp.y < -0.95)
    assert.ok(invertedDir.x > 0.95)
    assert.ok(Math.abs(view.camera.position.y - 1.19) < 1e-5)
    assert.ok(Math.abs(view.camera.position.z - 0.26) < 1e-5)

    // Pointing straight up preserves horizontal yaw instead of snapping to zero.
    const previousYaw = driving.yaw
    setAttitude(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2))
    update()
    assert.equal(driving.yaw, previousYaw)
    assert.ok(view.camera.getWorldDirection(new Vector3()).y > 0.95)

    // Chase mode remains upright when the car is upside down.
    setAttitude(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI))
    driving.set('chase')
    update()
    const chaseUp = new Vector3(0, 1, 0).applyQuaternion(view.camera.quaternion)
    assert.ok(chaseUp.y > 0.85)
})

test('SU7 entry settles smoothly into a tilted vehicle attitude', t =>
{
    const { driving, game, view, update } = fixture(t)
    game.view = view
    let time = 0
    t.mock.method(performance, 'now', () => time)
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.6)
    game.physicalVehicle.renderPose.quaternion = tilt.clone()
    game.physicalVehicle.renderPose.forward.set(1, 0, 0).applyQuaternion(tilt)
    const camera = view.camera
    camera.position.set(12, 14, 12)
    camera.lookAt(game.physicalVehicle.renderPose.position)
    const startQuat = camera.quaternion.clone()
    driving.set('driver')
    driving.beginEntry()
    update()
    assert.ok(camera.quaternion.angleTo(startQuat) < 1e-6)
    for(time = 20; time <= 1600; time += 20) update()
    assert.equal(driving.entry, null)
    const settled = camera.quaternion.clone()
    const settledPos = camera.position.clone()
    update()
    assert.ok(camera.quaternion.angleTo(settled) < 1e-6)
    assert.ok(camera.position.distanceTo(settledPos) < 1e-6)
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).z > 0.5)
})

function mockCockpitCanvas(t)
{
    const previousImage = globalThis.Image
    const previousDocument = globalThis.document
    t.after(() => { globalThis.Image = previousImage; globalThis.document = previousDocument })
    const paint = []
    globalThis.Image = class { complete = true; naturalWidth = 512 }
    globalThis.document = {
        createElement: () => ({ getContext: () => new Proxy({}, {
            get: (target, key) => target[key] ?? ((...args) => paint.push([key, ...args]))
        }) })
    }
    return paint
}

test('Ultra’s live instruments and windshield survive the real vehicle template clone', t =>
{
    const paint = mockCockpitCanvas(t)
    const { game, view, driving, update } = fixture(t, true)
    const source = new Group()
    for(let i = 1; i <= 4; i++)
    {
        const rim = new Mesh(new BoxGeometry(.003, .007, .007))
        rim.name = `Rim_${i}`
        rim.position.set(i % 2 ? .0083 : -.0083, .0035, i <= 2 ? .0154 : -.0146)
        source.add(rim)
    }
    const glass = new Mesh()
    glass.name = 'carGlass_front_1_su7Pro_Windows_0'
    const steeringWheel = new Mesh()
    steeringWheel.name = 'carInternal_SteeringWheel_SW_Texture_0'
    const sideGlass = new Mesh()
    sideGlass.name = 'carGlass_front_2_Side_2_Car glass_Windows_0'
    source.add(glass, steeringWheel, sideGlass)
    const template = rigSu7Ultra(source, su7Ultra.fit)
    template.getObjectByName(ultraCabinParts.steeringWheel).userData.droppedByClone = true
    const chassis = template.clone().getObjectByName('chassis')
    const pane = chassis.getObjectByName(ultraCabinParts.windshield)
    const sidePane = chassis.getObjectByName(ultraCabinParts.driverWindow)
    const wheel = chassis.getObjectByName(ultraCabinParts.steeringWheel)
    assert.equal(wheel.userData.droppedByClone, undefined)
    game.vehicles.current = su7Ultra
    game.visualVehicle.parts.chassis = chassis
    game.visualVehicle.bodyOffset = () => 0.08
    game.visualVehicle.wheels.steering = .4
    Object.assign(game.physicalVehicle, { xzSpeed: 20, position: new Vector3(5, 0, 10) })
    game.ticker.elapsed = 1
    game.map = { textureUrl: 'map.png', artwork: { get: () => ({ src: 'map.png' }) }, worldToMap: p => ({ x: p.x / 100, y: p.z / 100 }) }
    game.terrain = { size: 100 }
    game.respawns = { items: new Map() }
    const pose = game.physicalVehicle.renderPose
    pose.quaternion = new Quaternion().setFromEuler(new Euler(0.28, 0.12, -0.16))
    driving.set('driver')
    update()
    const eye = new Vector3(...su7Ultra.inlineCabin.eye)
    eye.y += 0.08
    const orientation = driving.cabinOrientation(pose, 0, new Quaternion())
    assert.ok(view.camera.position.distanceTo(eye.applyQuaternion(orientation).add(pose.position)) < 1e-8)
    assert.ok(chassis.visible && !pane.visible && !sidePane.visible)
    const ultra = driving.ultraCockpit
    assert.equal(wheel.parent, ultra.pivot)
    assert.ok(ultra.wheelAngle > 0 && ultra.cluster.mesh.visible && ultra.mapScreen.mesh.visible)
    assert.ok(paint.some(([op, value]) => op === 'fillText' && value === '72'))
    assert.ok(paint.some(([op]) => op === 'drawImage'))
    driving.set('chase')
    update()
    assert.ok(chassis.visible && pane.visible && sidePane.visible)
    assert.ok(!ultra.cluster.mesh.visible && !ultra.mapScreen.mesh.visible && ultra.wheelAngle === 0)
    driving.set('driver')
    update()
    assert.ok(!pane.visible)
    game.vehicles.current = undefined
    game.visualVehicle.parts.chassis = new Group()
    update()
    assert.ok(pane.visible && sidePane.visible && chassis.visible)
    assert.equal(chassis.getObjectByName('ultraCenterMap'), undefined)
})

test('exterior-only vehicle leaves first person without replacing the Ultra preference', t =>
{
    const { game, driving, prefs } = fixture(t)
    driving.set('driver')
    assert.equal(prefs.get('cheng-world.view'), 'driver')
    game.vehicles.current = { id: 'exterior-only', inlineCabin: null }
    driving.refreshVehicle()
    assert.equal(driving.mode, 'chase')
    assert.equal(prefs.get('cheng-world.view'), 'driver')
    assert.deepEqual(driving.availableModes(), ['overhead', 'chase', 'chaseFar'])
    game.vehicles.current = su7Ultra
    driving.set('driver')
    assert.equal(driving.mode, 'driver')
})

test('YU7 uses its own camera and steering rim, restoring the windshield on chase', t =>
{
    mockCockpitCanvas(t)
    const { game, view, driving, chassis, update } = fixture(t, true)
    game.vehicles.current = yu7
    const windshield = new Group()
    windshield.name = yu7CabinParts.windshield
    const column = new Group()
    column.name = 'yu7OriginalColumn'
    const steeringParts = [new Group(), new Group()]
    for(const part of steeringParts) part.name = yu7CabinParts.steeringWheel
    chassis.add(windshield, column, ...steeringParts)

    assert.deepEqual(driving.availableModes(), ['overhead', 'driver', 'chase', 'chaseFar'])
    game.visualVehicle.wheels.steering = .45
    game.physicalVehicle.renderPose.quaternion = new Quaternion()
    game.visualVehicle.bodyOffset = () => .05
    driving.set('driver')
    update()
    assert.equal(driving.mode, 'driver')
    assert.equal(driving.ultraCockpit, undefined)
    assert.equal(windshield.visible, false)
    assert.equal(column.parent, chassis)
    assert.ok(driving.yu7Cockpit.steering.angle > 0)
    for(const part of steeringParts) assert.equal(part.parent, driving.yu7Cockpit.steering.wheel)
    assert.ok(view.camera.position.distanceTo(new Vector3(-.10, .89, -.26)) < 1e-6)
    assert.ok(view.camera.getWorldDirection(new Vector3()).x > .98)

    const { steering: wheel, displays } = driving.yu7Cockpit
    assert.equal(displays.mapScreen.mesh.visible, true)
    driving.set('chase')
    update()
    assert.equal(windshield.visible, true)
    assert.equal(displays.mapScreen.mesh.visible, false)
    assert.equal(wheel.angle, 0)
    game.vehicles.current = su7Ultra
    game.visualVehicle.parts.chassis = new Group()
    update()
    assert.equal(wheel.wheel.parent, null)
    for(const part of steeringParts) assert.equal(part.parent, chassis)
})
