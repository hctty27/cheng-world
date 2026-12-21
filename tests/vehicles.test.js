import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { BoxGeometry, Group, Mesh } from 'three'
import { VehicleManager } from '../sources/Game/Vehicles/VehicleManager.js'
import { su7Ultra, yu7, su7Pro, vehicles } from '../sources/data/vehicles.js'

const storageKey = 'cheng-world.vehicle'
const ultraPath = 'vehicle/xiaomi-su7-ultra.glb?cb=3'

function fixture(t, saved, catalog)
{
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    t.after(() => previous ? Object.defineProperty(globalThis, 'localStorage', previous) : delete globalThis.localStorage)
    const preferences = new Map(saved ? [[ storageKey, saved ]] : [])
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: key => preferences.get(key),
        setItem: (key, value) => preferences.set(key, value)
    } })
    const scene = new Group()
    for(let i = 1; i <= 4; i++)
    {
        const rim = new Mesh(new BoxGeometry(.003, .007, .007))
        rim.name = `Rim_${i}`
        rim.position.set(i % 2 ? .0083 : -.0083, .0035, i <= 2 ? .0154 : -.0146)
        scene.add(rim)
    }
    const paths = []
    const game = { resourcesLoader: {
        cache: new Map(),
        load: async ([[, path]]) => {
            paths.push(path)
            return { vehicle: { scene } }
        }
    } }
    return { manager: new VehicleManager(game, catalog), game, scene, paths, preferences }
}

test('Garage includes the new winged SU7 Pro, with Ultra first', () =>
{
    assert.deepEqual(vehicles, [ su7Ultra, yu7, su7Pro ])
    assert.equal(yu7.mapIcon, 'ui/map/player-yu7.svg')
    assert.equal(su7Ultra.mapIcon, 'ui/map/player-su7-ultra.svg')
    assert.ok(existsSync(new URL('../local-assets/xiaomi-su7-ultra.glb', import.meta.url)))
    for(const path of ['vehicle/default.glb','vehicle/oldSchool.glb','vehicle/xiaomi-su7-pro-2024.glb','vehicle/su7-cockpit.glb','ui/map/player-su7.webp'])
        assert.ok(!existsSync(new URL(`../static/${path}`, import.meta.url)), path)
})

for(const saved of [ undefined, 'xiaomi-su7-pro-2024', 'default', 'oldSchool', 'bugatti-tourbillon', 'xiaomi-su7-ultra' ])
test(`An empty or saved ${saved} profile loads and records Ultra only`, async t =>
{
    const { manager, scene, paths, preferences } = fixture(t, saved)
    assert.equal(manager.current, su7Ultra)
    const model = await manager.initial()
    assert.equal(preferences.get(storageKey), su7Ultra.id)
    assert.deepEqual(paths, [ultraPath])
    assert.equal(scene.children.length, 4)
    assert.equal(model.getObjectByName('wheelCylinder').children.length, 1)
    assert.ok(model.getObjectByName('chassis'))
    assert.equal(await manager.select(su7Ultra), true)
})

test('A missing or malformed Ultra fails rather than loading a substitute and can be retried', async t =>
{
    const { manager, game, scene, preferences } = fixture(t, 'default')
    const paths = []
    game.resourcesLoader.load = async ([[, path]]) =>
    {
        paths.push(path)
        if(paths.length === 1) throw new Error('missing')
        return { vehicle: { scene: paths.length === 2 ? new Group() : scene } }
    }
    await assert.rejects(manager.initial(), /missing/)
    await assert.rejects(manager.initial(), /Incomplete SU7 Ultra/)
    assert.equal(preferences.get(storageKey), 'default')
    await manager.initial()
    assert.deepEqual(paths, [ultraPath, ultraPath, ultraPath])
    assert.equal(preferences.get(storageKey), su7Ultra.id)
    await assert.rejects(manager.select({ id: 'default' }), /Vehicle not available/)
    assert.deepEqual(paths, [ultraPath, ultraPath, ultraPath])
})

function yu7Fixture()
{
    const raw = new Group()
    for(const x of [ -.008, .008 ])
    for(const z of [ -.01406, .01432 ])
    {
        for(const name of ['carTyre_02', 'carWheelHub_ACAL09', 'carWheelRim_ACAL09'])
        {
            const assembly = new Group()
            assembly.name = name
            assembly.position.set(x, .00407, z)
            assembly.add(new Mesh(new BoxGeometry(.002, .007, .007)))
            raw.add(assembly)
        }
    }
    return raw
}

test('Production defaults to Ultra, switches YU7 in both directions and restores the last choice', async t =>
{
    const { manager, game, scene, preferences } = fixture(t)
    const changes = []
    const yu7Source = yu7Fixture()
    game.visualVehicle = { replace: (model, next) => changes.push([model, next]) }
    game.physicalVehicle = { fitVehicle: fit => changes.push(fit) }
    game.resourcesLoader.load = async ([[, path]]) => ({vehicle: {scene: path === ultraPath ? scene : yu7Source}})
    await manager.initial()
    assert.equal(manager.current, su7Ultra)
    await manager.select(yu7)
    assert.equal(manager.current, yu7)
    assert.equal(preferences.get(storageKey), yu7.id)
    assert.equal(changes[0][0].getObjectByName('wheelCylinder').children.length, 3)
    assert.equal(changes[0][1], yu7)
    assert.equal(changes[1], yu7.fit)
    assert.equal(new VehicleManager(game).current, yu7)
    await manager.select(su7Ultra)
    assert.equal(manager.current, su7Ultra)
    assert.equal(changes[3], su7Ultra.fit)
})

test('If the saved YU7 model is absent, the game returns to Ultra without deleting either choice', async t =>
{
    const { manager, game, scene, preferences } = fixture(t, yu7.id)
    t.mock.method(console, 'warn', () => {})
    const paths = []
    game.resourcesLoader.load = async ([[, path]]) =>
    {
        paths.push(path)
        if(path !== ultraPath) throw new Error('missing YU7')
        return {vehicle: {scene}}
    }
    assert.equal(manager.current, yu7)
    await manager.initial()
    assert.equal(manager.current, su7Ultra)
    assert.equal(preferences.get(storageKey), su7Ultra.id)
    assert.deepEqual(paths, [ 'vehicle/xiaomi-yu7-2025.glb?cb=2', ultraPath ])
    await assert.rejects(manager.select(yu7), /missing YU7/)
    assert.equal(manager.current, su7Ultra)
})

test('browse and driving share the validated YU7 rig; the hot switch commits before an async turn', async t =>
{
    const { manager, game, scene, paths } = fixture(t)
    const download = Promise.withResolvers()
    const notifications = []
    game.resourcesLoader.load = async ([[, path]]) =>
    {
        paths.push(path)
        return { vehicle: { scene: path === ultraPath ? scene : await download.promise } }
    }
    game.visualVehicle = { replace: (model, vehicle) => notifications.push([model, vehicle]) }
    game.physicalVehicle = { fitVehicle: fit => notifications.push(fit) }
    await manager.initial()
    const preview = manager.load(yu7)
    const anotherPreview = manager.load(yu7)
    assert.deepEqual(paths, [ultraPath, 'vehicle/xiaomi-yu7-2025.glb?cb=2'])
    assert.equal(manager.current, su7Ultra)
    download.resolve(yu7Fixture())
    const template = await preview
    assert.equal(await anotherPreview, template)
    const selecting = manager.select(yu7)
    assert.equal(manager.current, yu7)
    assert.equal(await selecting, true)
    assert.notEqual(notifications[0][0], template)
    assert.equal(await manager.load(yu7), template)
    assert.equal(await manager.select(su7Ultra), true)
    assert.equal(await manager.select(yu7), true)
    assert.equal(paths.length, 2)
})

test('SU7 Pro switches without changing the default and retains the donor rear wing', async t =>
{
    const { manager, game, scene, preferences } = fixture(t)
    const raw = new Group()
    for(const [index, suffix] of ['FrontL', 'FrontR', 'RearL', 'RearR'].entries())
    {
        const wheel = new Mesh(new BoxGeometry(.003, .007, .007))
        wheel.name = `3DWheel_${suffix.slice(0, -1)}_${suffix.at(-1)}`
        wheel.position.set(index % 2 ? -.0085 : .0085, .0034, index < 2 ? .015 : -.015)
        raw.add(wheel)
    }
    const wing = new Mesh(new BoxGeometry(.013, .001, .003))
    wing.name = 'SU7_Pro_Rear_Wing'
    wing.position.set(0, .011, -.023)
    raw.add(wing)
    game.resourcesLoader.load = async ([[, path]]) => ({ vehicle: { scene: path === ultraPath ? scene : raw } })
    let current
    game.visualVehicle = { replace: (model, vehicle) => { current = { model, vehicle } } }
    game.physicalVehicle = { fitVehicle: () => {} }
    await manager.initial()
    assert.equal(manager.current, su7Ultra)
    await manager.select(su7Pro)
    assert.equal(current.vehicle, su7Pro)
    assert.equal(preferences.get(storageKey), su7Pro.id)
    assert.equal(new VehicleManager(game).current, su7Pro)
    assert.ok(current.model.getObjectByName('chassis').getObjectByName('SU7_Pro_Rear_Wing'))
    assert.equal(current.model.getObjectByName('wheelCylinder').children.length, 1)
    assert.equal(raw.children.length, 5)
    await manager.select(su7Ultra)
    assert.equal(manager.current, su7Ultra)
})
