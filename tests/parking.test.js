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

test('SU7 crosses West Bay Bridge and circles the mountain in both directions', async t => {
    const { route, stops, bridge } = await import('../sources/maps/classic/ridge.js')
    const { buildRidge } = await import('../sources/maps/classic/ridgeMesh.js')
    const { car, player, tick, game } = fixture(t, vehicles.find(v => v.id === 'xiaomi-su7-pro-2024'))
    // Start from the original race straight, with the original ground under the wheels.
    game.physics.world.removeRigidBody(game.physics.physicals.find(p => p.type === 'fixed').body)
    const { readFile } = await import('node:fs/promises')
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const bytes = await readFile(new URL('../static/terrain/terrain.glb',import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
    const { attributes, index } = scene.children[0].geometry
    game.physics.getPhysical({type:'fixed',colliders:[{
        shape:'trimesh', category:'floor', parameters:[attributes.position.array,new Uint32Array(index.array)]
    }]})
    const { colliders } = buildRidge()
    game.physics.getPhysical({ type:'fixed', friction:.2, colliders })
    for(const {p,yaw} of Object.values(stops)) {
        car.moveTo({x:p.x,y:p.y+4,z:p.z},yaw)
        tick(60,120)
        assert.equal(car.wheels.inContactCount,4)
        assert.ok(Math.abs(car.position.y-p.y-1.1)<.25)
    }
    const approach = Array.from({length:7},(_,i)=>({
        p:bridge[0].p.clone().set(-36-i,0,-7),yaw:Math.PI
    }))
    const link = [...approach,...bridge.filter((_,i)=>i%2===0)]
    for(const ring of [route,route.slice().reverse()]) {
        const path = [...link,...ring,...link.slice().reverse()]
        const {p,yaw} = path[1]
        car.moveTo({x:p.x,y:p.y+2,z:p.z},yaw)
        player.accelerating = player.steering = 0
        tick(60,80)
        let i=1, peak=0
        for(let frame=0; frame<6500 && i<path.length-6; frame++) {
            const pos = car.position
            while(i<path.length-6 && pos.distanceTo(path[i+1].p)<pos.distanceTo(path[i].p)) i++
            const target = path[i+5].p.clone().sub(pos).normalize()
            const cross = car.forward.z*target.x-car.forward.x*target.z
            player.steering = Math.max(-1,Math.min(1, cross*2.7))
            player.accelerating = car.xzSpeed<7 ? .4 : 0
            player.braking = car.xzSpeed>9 ? .15 : 0
            tick()
            peak=Math.max(peak,pos.y)
            assert.ok(pos.distanceTo(path[i].p)<4, 'off route at '+i+' '+pos.toArray())
        }
        assert.ok(car.position.x > -43)
        assert.ok(peak>16 && i>=path.length-6, 'stopped at '+i)
    }
})

test('SU7 drives directly into the village over the eastern shore and can land at every eastern stop', async t => {
    const { buildTown } = await import('../sources/maps/classic/festival/town.js')
    const { destinations } = await import('../sources/maps/classic/festival/layout.js')
    const { car, player, tick, game } = fixture(t, vehicles.find(v => v.id === 'xiaomi-su7-pro-2024'))
    game.physics.world.removeRigidBody(game.physics.physicals.find(p => p.type === 'fixed').body)
    const { readFile } = await import('node:fs/promises')
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const bytes = await readFile(new URL('../static/terrain/terrain.glb',import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
    const { attributes, index } = scene.children[0].geometry
    game.physics.getPhysical({type:'fixed',colliders:[{
        shape:'trimesh', category:'floor', parameters:[attributes.position.array,new Uint32Array(index.array)]
    }]})
    game.physics.getPhysical({type:'fixed',friction:.2,colliders:buildTown(true).colliders})
    for(const {x,z,yaw} of Object.values(destinations)) {
        car.moveTo({x,y:4.5,z},yaw)
        tick(60,120)
        assert.equal(car.wheels.inContactCount,4)
        assert.ok(Math.abs(car.position.y-1.6)<.25)
    }
    car.moveTo({x:75,y:2,z:6},0)
    tick(60,100)
    for(let i=0;i<1100 && car.position.x<destinations.town.x;i++){
        player.accelerating = car.xzSpeed<7 ? .4 : 0
        tick()
        assert.ok(car.position.y>.6 && Math.abs(car.position.z-6)<3,car.position.toArray().join())
    }
    assert.ok(car.position.x>=destinations.town.x,car.position.toArray().join())
})
