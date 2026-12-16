import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { Events } from '../sources/Game/Events.js'
import { Physics } from '../sources/Game/Physics/Physics.js'
import { PhysicsVehicle } from '../sources/Game/Physics/PhysicsVehicle.js'
import { vehicles } from '../sources/data/vehicles.js'
import { clearances, warningBand, metre } from '../sources/Game/Vehicles/ParkingRadar.js'

// Rapier ships browser-style extensionless imports. Resolve just those in Node 24.
const hooks = registerHooks({
    resolve(id, context, next)
    {
        if(context.parentURL?.includes('/@dimforge/rapier3d/') && id.startsWith('.') && !/\.(js|wasm)$/.test(id))
        {
            try { return next(id + '.js', context) }
            catch { return next(id + '/index.js', context) }
        }
        return next(id, context)
    }
})
const RAPIER = await import('@dimforge/rapier3d/rapier.js')
hooks.deregister()

function fixture(t, model)
{
    const ticker = { events: new Events(), elapsed: 0 }
    const player = { steering: 0, braking: 0, boosting: 0, accelerating: 0, suspensions: Array(4).fill('low') }
    const game = {
        RAPIER, ticker, player, debug: { active: false }, world: {}, water: { surfaceElevation: -1 },
        objects: { add: (_, desc) => ({ physical: game.physics.getPhysical(desc) }) }
    }
    const physics = game.physics = new Physics(game)
    t.after(() => { physics.eventQueue.free(); physics.world.free() })
    physics.getPhysical({
        type: 'fixed', position: { x: 0, y: -0.5, z: 0 },
        colliders: [{ shape: 'cuboid', parameters: [100, 0.5, 100], category: 'floor' }]
    })
    const car = game.physicalVehicle = new PhysicsVehicle(game)
    car.fitVehicle(model.fit)
    car.moveTo({ x: 39, y: 4, z: 38 }, -0.23)
    function tick(fps = 60, count = 1)
    {
        ticker.deltaScaled = 2 / fps
        for(let i = 0; i < count; i++)
        {
            ticker.elapsed += 1 / fps
            ticker.events.trigger('tick')
        }
    }
    tick(60, 120)
    return { car, player, tick, game }
}

for(const model of vehicles)
{
    test(model.id + ' settles after braking and resumes driving with full grip', t =>
    {
        const { car, player, tick } = fixture(t, model)
        player.accelerating = 1
        tick(60, 14)
        assert.ok(car.xzSpeed > 1)
        player.accelerating = 0
        player.braking = 1
        tick(30, 12)
        player.braking = 0
        tick(60, 120)
        assert.equal(car.wheels.inContactCount, 4)
        assert.ok(car.xzSpeed < 0.001)
        const position = car.position.clone()
        const heading = car.yRotation
        for(const fps of [60, 30, 120, 45, 60])
        {
            for(let i = 0; i < fps; i++)
            {
                tick(fps)
                assert.ok(car.renderPose.position.distanceTo(position) < 0.0001)
                assert.ok(Math.abs(car.yRotation - heading) < 0.0001)
            }
        }
        player.accelerating = -1
        tick(60, 10)
        assert.ok(car.forwardSpeed < -1)
        assert.equal(car.controller.wheelSideFrictionStiffness(0), car.wheels.settings.sideFrictionStiffness)
    })
}

test('The same input covers the same distance at 30, 60 and 120 Hz', t =>
{
    const runs = [30, 60, 120].map(fps =>
    {
        const { car, player, tick } = fixture(t, vehicles[0])
        player.accelerating = 1
        player.steering = 0.2
        let distance = 0
        for(let i = 0; i < fps; i++)
        {
            tick(fps)
            distance += car.frameDistance
        }
        return { position: car.position.clone(), distance }
    })
    assert.ok(runs[0].distance > 1)
    for(const run of runs.slice(1))
    {
        assert.deepEqual(run.position, runs[0].position)
        assert.ok(Math.abs(run.distance - runs[0].distance) < 1e-8)
    }
})

test('High refresh frames interpolate motion and respawns reset both poses', t =>
{
    const { car, player, tick } = fixture(t, vehicles[0])
    player.accelerating = 1
    tick(60, 10)
    const end = car.position.clone()
    const start = car.renderPose.position.clone()
    assert.ok(start.distanceTo(end) > 0.01)
    tick(120)
    assert.deepEqual(car.position, end)
    assert.deepEqual(car.renderPose.position, start.lerp(end, 0.5))
    car.moveTo({ x: -10, y: 4, z: 0 }, Math.PI)
    tick(144)
    assert.deepEqual(car.renderPose.position, car.position)
    assert.ok(car.renderPose.forward.x < -0.99)
    assert.equal(car.xzSpeed, 0)
})

test('A parked car still responds to impacts and jumps', t =>
{
    const { car, tick } = fixture(t, vehicles[0])
    const body = car.chassis.physical.body
    const rest = car.position.clone()
    body.applyImpulse({ x: 4, y: 0, z: 0 }, true)
    tick()
    assert.ok(car.position.x > rest.x + 0.01)
    car.flip.jump()
    tick(60, 8)
    assert.ok(car.position.y > rest.y + 0.5)
    assert.equal(car.wheels.inContactCount, 0)
    assert.equal(car.controller.wheelSideFrictionStiffness(0), car.wheels.settings.sideFrictionStiffness)
})

test('Coasting to a stop remains stable when time slows down and resumes', t =>
{
    const { car, player, tick, game } = fixture(t, vehicles[1])
    player.accelerating = 1
    tick(30, 14)
    player.accelerating = 0
    tick(60, 240)
    assert.ok(car.xzSpeed < 0.001)
    const position = car.position.clone()
    const heading = car.yRotation
    for(const scale of [0.5, 0, 2])
    {
        game.ticker.deltaScaled = scale / 60
        for(let i = 0; i < 120; i++)
        {
            game.ticker.events.trigger('tick')
            assert.ok(car.renderPose.position.distanceTo(position) < 0.0001)
            assert.ok(Math.abs(car.yRotation - heading) < 0.0001)
        }
    }
})

test('Radar measures from the bumper, ignores the car and sensors, and identifies the blocked side', t =>
{
    const model = vehicles[0]
    const { game, car, tick } = fixture(t, model)
    game.vehicles = { current: model }
    const forward = car.renderPose.forward.clone().setY(0).normalize()
    const right = car.sideward.clone().setY(0).normalize()
    const scan = () => clearances(game, forward, right)
    assert.deepEqual(scan(), Array(8).fill(Infinity))
    const [length, , width, offset] = model.fit.colliders[2]
    function obstacle(axis, distance, sensor)
    {
        const p = car.position.clone().addScaledVector(axis, distance)
        const collider = RAPIER.ColliderDesc.ball(0.12).setTranslation(p.x, p.y - 0.56, p.z)
        game.physics.world.createCollider(collider.setSensor(sensor))
    }
    obstacle(forward, length + offset + 0.3, true)
    obstacle(forward, offset - length - 0.12 - 0.4 * metre, false)
    obstacle(right, width + 0.12 + 1.6 * metre, false)
    tick()
    const distances = scan()
    assert.equal(distances[0], Infinity)
    assert.ok(Math.abs(distances[4] - 0.4) < 0.01)
    assert.ok(Math.abs(distances[2] - 1.6) < 0.01)
    assert.equal(distances[6], Infinity)
    assert.deepEqual([Infinity, 2.1, 2, 1, 0.9, 0.5, 0.4, 0].map(warningBand), [0, 0, 1, 1, 2, 2, 3, 3])
})
