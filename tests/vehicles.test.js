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
