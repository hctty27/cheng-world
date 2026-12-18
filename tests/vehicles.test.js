import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Group } from 'three/webgpu'
import { VehicleManager } from '../sources/Game/Vehicles/VehicleManager.js'
import { classic, retro, su7, vehicles } from '../sources/data/vehicles.js'

function fixture(t, saved)
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const preferences = new Map([[ 'cheng-world.vehicle', saved ]])
    const storage = { getItem: key => preferences.get(key), setItem: (key, value) => preferences.set(key, value) }
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
    t.after(() => previous ? Object.defineProperty(globalThis, 'localStorage', previous) : delete globalThis.localStorage)

    const scene = new Group()
    for(const [ root, part ] of [ [ 'chassis', 'bodyPainted' ], [ 'wheelContainer', 'wheelCylinder' ] ])
    {
        const group = new Group()
        group.name = root + '001'
        group.add(Object.assign(new Group(), { name: part }))
        scene.add(group)
    }
    const calls = []
    const game = {
        resourcesLoader: {
            cache: new Map(),
            load: async () => ({ vehicle: { scene } })
        },
        physicalVehicle: { fitVehicle: fit => calls.push(fit) },
        visualVehicle: { replace: model => calls.push(model) }
    }
    return { game, calls, scene, storage, manager: new VehicleManager(game, true) }
}

test('Each GLB variant includes the driving rig and the SU7 light groups', () =>
{
    for(const vehicle of [ ...vehicles, retro ])
    {
        assert.ok(vehicle.mapIcon)
        const iconWebp = readFileSync(new URL(`../static/${vehicle.mapIcon}`, import.meta.url))
        assert.equal(iconWebp.toString('ascii', 0, 4), 'RIFF')
        assert.equal(iconWebp.toString('ascii', 8, 12), 'WEBP')
        const iconPng = readFileSync(new URL(`../static/${vehicle.mapIcon.replace(/\.webp$/, '.png')}`, import.meta.url))
        assert.equal(iconPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')

        for(const suffix of [ '', '-compressed' ])
        {
            const file = new URL(`../static/vehicle/${vehicle.id}${suffix}.glb`, import.meta.url)
            const buffer = readFileSync(file)
            assert.equal(buffer.readUInt32LE(8), buffer.length)
            const asset = JSON.parse(buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString())
            const names = asset.nodes.map(node => node.name)
            for(const prefix of [ 'chassis', 'bodyPainted', 'wheelContainer', 'wheelCylinder' ])
                assert.ok(names.some(name => name.startsWith(prefix)), prefix)
            if(vehicle === su7)
            {
                for(const name of [ 'blinkerLeft', 'blinkerRight', 'stopLights', 'backLights' ])
                    assert.ok(names.includes(name), name)

                const materialFor = name =>
                {
                    const mesh = asset.nodes.find(node => node.name === name).mesh
                    return asset.materials[asset.meshes[mesh].primitives[0].material].pbrMetallicRoughness
                }
                const badges = materialFor('su7RearBadges')
                const mirrors = materialFor('su7Part3')
                assert.equal(materialFor('su7CenterBadge'), mirrors)
                assert.ok(badges.baseColorFactor.slice(0, 3).every(channel => channel < 0.01))
                assert.ok(mirrors.baseColorFactor.slice(0, 3).every(channel => channel > 0.4))
            }
        }
    }
})

test('First visit, switching, reload and temporary retro mode keep distinct state', async t =>
{
    const { manager, game, scene, calls } = fixture(t, 'unknown')
    assert.equal(manager.current, su7)
    await manager.select(classic)
    assert.notEqual(calls[0], scene)
    assert.equal(calls[1], classic.fit)
    await manager.select(retro, false)
    assert.equal(manager.current, retro)
    assert.equal(new VehicleManager(game, true).current, classic)
})

test('Missing or malformed assets preserve the driving car and allow a retry', async t =>
{
    const { manager, game, calls, storage } = fixture(t, classic.id)
    const loader = game.resourcesLoader
    const original = loader.load
    loader.load = async () => ({ vehicle: { scene: new Group() } })
    await assert.rejects(manager.select(su7), /Missing chassis/)
    assert.equal(manager.current, classic)
    assert.equal(storage.getItem('cheng-world.vehicle'), classic.id)
    assert.deepEqual(calls, [])
    loader.load = original
    await manager.select(su7)
    assert.equal(new VehicleManager(game, false).current, su7)
})

test('Boot falls back to the original car when the SU7 cannot load', async t =>
{
    const { manager, game, scene } = fixture(t)
    const paths = []
    game.resourcesLoader.load = async ([[ , path ]]) =>
    {
        paths.push(path)
        if(path.includes(su7.id))
            throw new Error('offline')
        return { vehicle: { scene } }
    }
    t.mock.method(console, 'warn', () => {})
    assert.equal(await manager.initial(), scene)
    assert.equal(manager.current, classic)
    assert.deepEqual(paths, [ 'vehicle/xiaomi-su7-pro-2024-compressed.glb?cb=5', 'vehicle/default-compressed.glb?cb=3' ])
})

test('A late response cannot replace a more recent selection', async t =>
{
    const { manager, game, calls, scene } = fixture(t)
    const delayed = Promise.withResolvers()
    const original = game.resourcesLoader.load
    game.resourcesLoader.load = ([[ , path ]]) => path.includes('default') ? delayed.promise : original()
    const first = manager.select(classic)
    await manager.select(su7)
    delayed.resolve({ vehicle: { scene } })
    assert.equal(await first, false)
    assert.deepEqual(calls, [])
    assert.equal(manager.current, su7)
})

test('Blocked storage still allows switching in memory', async t =>
{
    const { storage, game } = fixture(t)
    storage.getItem = storage.setItem = () => { throw new Error('blocked') }
    const manager = new VehicleManager(game, false)
    assert.equal(manager.current, su7)
    await manager.select(classic)
    assert.equal(manager.current, classic)
})

test('Optional Ultra rig removes baked-in wheel sets and centers the reusable wheel', async () => {
    const THREE = await import('three')
    const { rigSu7Ultra } = await import('../sources/Game/Vehicles/rigSu7Ultra.js')
    const { su7Ultra } = await import('../sources/data/vehicles.js')
    assert.ok(!vehicles.includes(su7Ultra))
    const raw = new Group()
    for(let i = 0; i < 4; i++)
    {
        const wheel = new THREE.Mesh(new THREE.BoxGeometry(.003, .007, .007))
        wheel.name = `Rim_${i + 1}`
        wheel.position.set(i % 2 ? -.0083 : .0083, .0035, i < 2 ? .0154 : -.0146)
        raw.add(wheel)
    }
    const rig = rigSu7Ultra(raw, su7Ultra.fit)
    assert.equal(raw.children.length, 4)
    assert.ok(!rig.getObjectByName('chassis').getObjectByName('Rim_1'))
    assert.ok(!rig.getObjectByName('Rim_2'))
    const center = new THREE.Box3().setFromObject(rig.getObjectByName('wheelCylinder')).getCenter(new THREE.Vector3())
    assert.ok(center.length() < 1e-8)
    raw.children[1].name = 'missing'
    assert.throws(() => rigSu7Ultra(raw, su7Ultra.fit), /Incomplete/)
})

test('A saved Ultra falls back to the default SU7 Pro when the local opt-in is disabled', t => {
    const { manager } = fixture(t, 'xiaomi-su7-ultra')
    assert.equal(manager.current, su7)
})

test('If an enabled Ultra is missing, starting preserves SU7 Pro as the first fallback', async t => {
    const { su7Ultra } = await import('../sources/data/vehicles.js')
    const { manager, game, scene } = fixture(t, su7Ultra.id)
    manager.current = su7Ultra
    const paths = []
    game.resourcesLoader.load = async ([[, path]]) => {
        paths.push(path)
        if(path.includes('ultra')) throw new Error('local asset missing')
        return { vehicle: { scene } }
    }
    assert.equal(await manager.initial(), scene)
    assert.equal(manager.current, su7)
    assert.deepEqual(paths, ['vehicle/xiaomi-su7-ultra.glb?cb=3', 'vehicle/xiaomi-su7-pro-2024-compressed.glb?cb=5'])
})
