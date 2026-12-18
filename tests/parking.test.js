import { GameEngine } from '../sources/engine/core/GameEngine.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { Events } from '../sources/Game/Events.js'
import { Physics } from '../sources/Game/Physics/Physics.js'
import { PhysicsVehicle } from '../sources/Game/Physics/PhysicsVehicle.js'
import { vehicles } from '../sources/data/vehicles.js'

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
        RAPIER, ticker, player, debug: { active: false },
        water: { surfaceElevation: -0.3, depthElevation: -1.5 },
        world: {},
        objects: { add: (_, desc) => ({ physical: game.physics.getPhysical(desc) }) }
    }
    const engine = new GameEngine(ticker)
    t.after(() => engine.dispose())
    const physics = game.physics = engine.mount('physics', context => new Physics(game, context))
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
    const { car, player, tick, game } = fixture(t, vehicles[0])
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

test('Rapier wheels sample live ice and recover normal grip on dry ground', t =>
{
    const { car, tick, game } = fixture(t, vehicles[0])
    const ground = car.controller.wheelGroundObject(0)
    assert.ok(ground)
    const surface = { ice: { physical: { body: ground.parent() } }, iceRatio: { value: 0.5 } }
    game.world.waterSurface = surface
    const normal = car.wheels.settings.frictionSlip
    const check = expected =>
    {
        tick()
        for(let i = 0; i < 4; i++)
            assert.ok(Math.abs(car.controller.wheelFrictionSlip(i) - expected) < 1e-6)
    }
    check((normal + 0.04) / 2)
    surface.iceRatio.value = 1
    check(0.04)
    surface.ice.physical.body = car.chassis.physical.body
    check(normal)
    game.world.waterSurface = null
    check(normal)
})

function wetTestDrive(t, { rain = 0, snow = 0, speed = 12, steer = 0, brake = 0, ice = false, airborne = false })
{
    const { car, player, tick, game } = fixture(t, vehicles[0])
    game.weather = { rain: { value: rain }, snow: { value: snow } }
    tick(60, 1200) // Forty simulated seconds, close to steady wetness.
    assert.equal(car.wheels.inContactCount, 4)
    if(ice)
    {
        game.world.waterSurface = {
            ice: { physical: { body: car.controller.wheelGroundObject(0).parent() } },
            iceRatio: { value: 1 }
        }
    }
    if(airborne)
    {
        car.flip.jump()
        tick(60, 8)
        assert.equal(car.wheels.inContactCount, 0)
    }

    const origin = car.position.clone()
    const forward = car.forward.clone()
    const heading = car.yRotation
    // Start every comparison from the same velocity, regardless of wetness.
    const body = car.chassis.physical.body
    const velocity = forward.clone().multiplyScalar(speed)
    if(airborne) velocity.y = 6
    body.setLinvel(velocity, true)
    car.speed = car.xzSpeed = speed
    player.steering = steer
    player.braking = brake
    return { car, player, tick, game, origin, heading }
}

test('Rapier: sustained rain slightly increases stopping distance under hard braking; drizzle stays dry', t =>
{
    function stop(options)
    {
        const { car, tick, origin } = wetTestDrive(t, { brake: 1, ...options })
        let frames = 0
        do tick()
        while(car.xzSpeed > .3 && ++frames < 160)
        assert.ok(frames < 160)
        return car.position.clone().sub(origin).length()
    }
    const dry = stop({})
    const wet = stop({ rain: .7 })
    assert.ok(wet > dry * 1.05 && wet < dry * 1.28, JSON.stringify({ dry, wet }))
    assert.equal(stop({ rain: .03 }), dry)
    assert.equal(stop({ rain: .7, snow: 1 }), dry)
    assert.equal(stop({ rain: .7, speed: 2 }), stop({ speed: 2 }))
    const dryBrisk = stop({ speed: 5.5 })
    const wetBrisk = stop({ rain: .7, speed: 5.5 })
    assert.ok(wetBrisk > dryBrisk * 1.01 && wetBrisk < dryBrisk * 1.2, JSON.stringify({ dryBrisk, wetBrisk }))
})

test('Rapier: the same fast steering input gives a little less turn-in on a wet road', t =>
{
    function turn(options)
    {
        const { car, tick, heading } = wetTestDrive(t, { steer: .8, ...options })
        tick(60, 12)
        return { angle: Math.abs(car.yRotation - heading), speed: car.xzSpeed }
    }
    const dry = turn({})
    const wet = turn({ rain: .7 })
    assert.ok(wet.angle < dry.angle * .995 && wet.angle > dry.angle * .72, JSON.stringify({ dry, wet }))
    assert.ok(wet.speed > dry.speed * .80, JSON.stringify({ dry, wet }))
    assert.deepEqual(turn({ rain: .7, speed: 2 }), turn({ speed: 2 }))
    const dryBrisk = turn({ speed: 5.5 })
    const wetBrisk = turn({ rain: .7, speed: 5.5 })
    assert.ok(wetBrisk.angle < dryBrisk.angle * .995 && wetBrisk.angle > dryBrisk.angle * .8, JSON.stringify({ dryBrisk, wetBrisk }))
})

test('Rapier: wetness changes neither airborne tire settings nor simulated braking on ice', t =>
{
    function state(options)
    {
        const { car, tick } = wetTestDrive(t, { brake: 1, steer: .5, ...options })
        tick()
        return [car.controller.wheelBrake(0), car.controller.wheelFrictionSlip(0),
            car.controller.wheelSideFrictionStiffness(0), car.position.clone()]
    }
    assert.deepEqual(state({ airborne: true, rain: .7 }), state({ airborne: true }))
    assert.deepEqual(state({ ice: true, rain: .7 }), state({ ice: true }))
})
