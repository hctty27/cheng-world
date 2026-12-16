import { dryEnvironment } from '../sources/world/map/MapEnvironment.ts'
import { classicEnvironment } from '../sources/maps/classic/environment.ts'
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
        RAPIER, ticker, player, debug: { active: false }, environment: classicEnvironment(() => undefined),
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

test('Rapier wheels sample live ice and recover normal grip on dry ground', t =>
{
    const { car, tick, game } = fixture(t, vehicles[0])
    const ground = car.controller.wheelGroundObject(0)
    assert.ok(ground)
    const surface = { ice: { physical: { body: ground.parent() } }, iceRatio: { value: 0.5 } }
    game.environment = classicEnvironment(() => surface)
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
    game.environment = dryEnvironment()
    check(normal)
})

test('a dry map below sea level does not apply water damping', t =>
{
    const { game, car } = fixture(t, vehicles[0])
    const body = car.chassis.physical.body
    body.setTranslation({ x: 0, y: -20, z: 0 }, true)
    game.physics.stepWorld()
    assert.equal(body.linearDamping(), 1)
    game.environment = dryEnvironment({ groundHeight: () => -21 })
    game.physics.stepWorld()
    assert.ok(Math.abs(body.linearDamping() - car.chassis.physical.linearDamping) < 1e-6)
    assert.ok(Math.abs(body.angularDamping() - car.chassis.physical.angularDamping) < 1e-6)
    assert.equal(game.environment.groundHeight(body.translation()), -21)
    assert.equal(game.environment.water, null)
})

test('both track levels remain driveable across chunk boundaries at speed', async t => {
    const { bindStatic, buildRoad, checkpoints, spawn, terrainTile, tileSize } = await import('../sources/maps/test-track/layout.js')
    const { ChunkStream } = await import('../sources/world/chunks/ChunkStream.ts')
    const road = buildRoad()
    for (const [index, axis, end] of [[0,'x',92],[2,'z',48]]) {
        const { game, car, player, tick } = fixture(t, vehicles[0])
        // Remove the fixture floor so only generated geometry supports the vehicle.
        const floor = game.physics.physicals.find(p => p.type === 'fixed')
        game.physics.world.removeRigidBody(floor.body)
        bindStatic(game, road)
        const stream = new ChunkStream(tileSize,(x,z,detail) => {
            const grid = terrainTile(x,z,detail)
            return {grid, dispose: detail === 'near' ? bindStatic(game,grid) : () => {}}
        })
        const { position,yaw } = spawn(road,checkpoints[index])
        car.moveTo(position,yaw)
        stream.update(position.x,position.z)
        tick(60,60)
        player.accelerating = player.boosting = 1
        let peak = 0, speed = 0
        for (let i=0; i<650 && car.position[axis] < end; i++) {
            const {x,z} = car.position
            stream.update(x,z,car.forward.x * car.xzSpeed,car.forward.z * car.xzSpeed)
            tick()
            assert.ok(car.position.y > 0.25)
            assert.ok(game.physics.world.bodies.len() <= 17)
            peak = Math.max(peak,car.position.y)
            speed = Math.max(speed,car.xzSpeed)
        }
        assert.ok(car.position[axis] >= end, 'crossing completed')
        assert.ok(speed > 18)
        assert.ok(index === 0 ? peak > 8 : peak < 3)
        stream.dispose()
        assert.equal(game.physics.world.bodies.len(),2)
    }
})

test('SU7 completes a Cape Bay lap on the generated deck with no terrain floor', async (t) => {
    const { buildRoad, stations, nearest } = await import('../sources/maps/cape/layout.ts')
    const { bindRoad } = await import('../sources/maps/cape/physics.js')
    const road = buildRoad()
    const { game, player, car, tick } = fixture(t, vehicles[0])
    game.physics.world.removeRigidBody(game.physics.physicals[0].body)
    const remove = bindRoad(game, road)
    const point = stations(road)[0]
    game.environment = dryEnvironment({ groundHeight: (p) => road.heightAt(p) ?? 0 })
    car.moveTo(point.position, point.yaw)
    tick(60, 90)
    let distance = 0,
        last = 0,
        max = 0,
        air = 0
    // Follow a point about ten units ahead, lifting off above 14 units/s.
    for (let i = 0; i < 5200; i++) {
        const { d, index } = nearest(road, car.position.x, car.position.z)
        const n = road.centers.length
        const dest = road.centers[(index + 6) % n],
            dx = dest.x - car.position.x,
            dz = dest.z - car.position.z
        const err = Math.atan2(dx * car.forward.z - dz * car.forward.x, dx * car.forward.x + dz * car.forward.z)
        player.steering = Math.max(-1, Math.min(1, err * 0.88))
        player.accelerating = car.xzSpeed < 14 ? 1 : 0
        if (!car.wheels.inContactCount) air++
        max = Math.max(max, d)
        distance += ((index - last + n * 1.5) % n) - n * 0.5
        last = index

        tick()
        if (distance >= n) break
    }
    assert.equal(air, 0)
    assert.ok(max < 3)
    remove()
    assert.equal(game.physics.world.bodies.len(), 1)
    assert.ok(distance >= road.centers.length)
})

test('SU7 drives a continuous circuit through both Cape Bay intersections and around the clock tower', async (t) => {
    const { buildRoad } = await import('../sources/maps/cape/layout.ts')
    const { bindRoad } = await import('../sources/maps/cape/physics.js')
    const { district, townY } = await import('../sources/maps/cape/town.ts')
    const road = buildRoad()
    const { game, player, car, tick } = fixture(t, vehicles[0])
    game.physics.world.removeRigidBody(game.physics.physicals[0].body)
    const remove = bindRoad(game, road)
    game.environment = dryEnvironment({ groundHeight: (p) => district(p.x,p.z) ? townY : road.heightAt(p) ?? 0 })
    car.moveTo({ x: -112, y: 5.45, z: 85 }, Math.PI / 2)
    tick(60, 90)
    for (const [x, z] of [[-112, 48], [-69, 48], [-69, 134], [-114, 134], [-114, 85]]) {
        for (let i = 0; i < 1100; i++) {
            const dx = x - car.position.x, dz = z - car.position.z
            if (Math.hypot(dx, dz) < 5) break
            const err = Math.atan2(dx * car.forward.z - dz * car.forward.x, dx * car.forward.x + dz * car.forward.z)
            player.steering = Math.max(-1, Math.min(1, err * 0.95))
            player.accelerating = car.xzSpeed < 6 ? 1 : 0
            tick()
            assert.ok(car.wheels.inContactCount > 0)
            assert.ok(car.position.y > 4.3 && car.position.y < 6)
        }
        assert.ok(Math.hypot(x - car.position.x, z - car.position.z) < 5, 'missed ' + [x, z] + ' at ' + car.position.toArray())
    }
    remove()
})

test('SU7 takes all five Cape Bay branches in both directions from ring to ring', async (t) => {
    const { buildRoad } = await import('../sources/maps/cape/layout.ts')
    const { bindRoad } = await import('../sources/maps/cape/physics.js')
    const { groundHeight } = await import('../sources/maps/cape/routes.ts')
    const road = buildRoad()
    const { game, player, car, tick } = fixture(t, vehicles[0])
    game.physics.world.removeRigidBody(game.physics.physicals[0].body)
    const remove = bindRoad(game, road)
    game.environment = dryEnvironment({ groundHeight: (p) => groundHeight(road, p) })
    for (const branch of road.routes) for (const dir of [1, -1]) {
        const [start, end] = dir === 1 ? [branch.from, branch.to] : [branch.to, branch.from]
        const n = road.normals[start.index]
        const path = [
            ...road.centers.slice(start.index - 11, start.index + 1),
            ...(dir === 1 ? branch.centers : branch.centers.slice().reverse()),
            ...road.centers.slice(end.index, end.index + 11)
        ]
        player.steering = player.accelerating = 0
        player.braking = 1
        car.moveTo(path[0].clone().setY(path[0].y + 1.45), Math.atan2(n.x, n.z))
        tick(60, 90)
        player.braking = 0
        let i = 0
        for (let frame = 0; frame < 2600 && i < path.length; frame++) {
            const { x, z } = car.position
            while (i < path.length && Math.hypot(path[i].x - x, path[i].z - z) < 6) i++
            if (i === path.length) break
            const dx = path[i].x - x, dz = path[i].z - z
            const err = Math.atan2(dx * car.forward.z - dz * car.forward.x, dx * car.forward.x + dz * car.forward.z)
            player.steering = Math.max(-1, Math.min(1, err * 1.14))
            player.accelerating = car.xzSpeed < 6 ? 1 : 0
            tick()
            assert.ok(car.wheels.inContactCount > 0, branch.id + ' airborne ' + [dir, i, x, z])
        }
        assert.equal(i, path.length, branch.id + ' missed ' + [dir, i, car.position.x, car.position.z])
    }
    remove()
})

test('SU7 drives into every lookout and garage bay forward and in reverse', async (t) => {
    const { buildRoad } = await import('../sources/maps/cape/layout.ts')
    const { bindRoad } = await import('../sources/maps/cape/physics.js')
    const { bays, inBay, groundHeight } = await import('../sources/maps/cape/routes.ts')
    const { game, player, car, tick } = fixture(t, vehicles[0])
    game.physics.world.removeRigidBody(game.physics.physicals[0].body)
    const road = buildRoad()
    const remove = bindRoad(game, road)
    game.environment = dryEnvironment({ groundHeight: (p) => groundHeight(road, p) })
    for (const dir of [-1, 1]) for (const { x, y, z, name } of bays) {
        const side = Math.sign(x)
        player.accelerating = 0
        player.braking = 1
        car.moveTo({ x: x - side * 9, y: y + 1.45, z }, dir === side ? 0 : Math.PI)
        tick(60, 90)
        player.braking = 0
        for (let i = 0; i < 600 && (x - car.position.x) * side > 0.25; i++) {
            player.accelerating = car.xzSpeed < 2.2 ? dir : 0
            tick()
        }
        player.accelerating = 0
        player.braking = 1
        tick(60, 90)
        assert.equal(inBay(car.position.x, car.position.z, car.xzSpeed, car.forward.x), name)
        assert.equal(car.wheels.inContactCount, 4)
    }
    remove()
})
