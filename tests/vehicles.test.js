import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { BoxGeometry, Group, Mesh } from 'three'
import { VehicleManager } from '../sources/Game/Vehicles/VehicleManager.js'
import { su7Ultra, yu7, su7Pro, defaultVehicle, vehicles } from '../sources/data/vehicles.js'

const storageKey = 'cheng-world.vehicle'
const proPath = 'vehicle/xiaomi-su7-pro-wing.glb?cb=4'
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

function proFixture()
{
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
    return raw
}

test('Garage lists the default winged SU7 Pro first', () =>
{
    assert.equal(defaultVehicle, su7Pro)
    assert.deepEqual(vehicles, [ su7Pro, su7Ultra, yu7 ])
    assert.equal(yu7.mapIcon, 'ui/map/player-yu7.svg')
    assert.equal(su7Ultra.mapIcon, 'ui/map/player-su7-ultra.svg')
    assert.ok(existsSync(new URL('../local-assets/xiaomi-su7-ultra.glb', import.meta.url)))
    for(const path of ['vehicle/default.glb','vehicle/oldSchool.glb','vehicle/xiaomi-su7-pro-2024.glb','vehicle/su7-cockpit.glb','ui/map/player-su7.webp'])
        assert.ok(!existsSync(new URL(`../static/${path}`, import.meta.url)), path)
})

for(const saved of [undefined, 'xiaomi-su7-pro-2024', 'default', 'oldSchool', 'bugatti-tourbillon'])
test(`An empty or obsolete ${saved} choice loads SU7 Pro without persisting a default`, async t =>
{
    const { manager, game, paths, preferences } = fixture(t, saved)
    const raw = proFixture()
    game.resourcesLoader.load = async ([[, path], rim]) => {
        paths.push(path)
        assert.deepEqual(rim, ['referenceRim', 'vehicle/su7-pro-reference-rim.glb', 'gltf'])
        return { vehicle: { scene: raw } }
    }
    assert.equal(manager.current, su7Pro)
    const model = await manager.initial()
    assert.equal(preferences.get(storageKey), saved)
    assert.deepEqual(paths, [proPath])
    assert.equal(raw.children.length, 5)
    assert.ok(model.getObjectByName('SU7_Pro_Rear_Wing'))
    assert.equal(await manager.select(su7Pro), true)
    assert.equal(preferences.get(storageKey), su7Pro.id)
})

test('When the new default is unavailable, retry it on the next visit and use Ultra for this visit', async t =>
{
    const { manager, game, scene, preferences, paths } = fixture(t)
    t.mock.method(console, 'warn', () => {})
    game.resourcesLoader.load = async ([[, path]]) =>
    {
        paths.push(path)
        if(path === proPath) throw new Error('missing')
        return { vehicle: { scene } }
    }
    await manager.initial()
    assert.deepEqual(paths, [proPath, ultraPath])
    assert.equal(manager.current, su7Ultra)
    assert.equal(preferences.get(storageKey), undefined)
    assert.equal(new VehicleManager(game).current, su7Pro)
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

test('Existing Ultra choice is retained, and YU7 can still be selected across visits', async t =>
{
    const { manager, game, scene, preferences } = fixture(t, su7Ultra.id)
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

test('Missing saved YU7 falls back to the default Pro without changing the saved choice', async t =>
{
    const { manager, game, preferences } = fixture(t, yu7.id)
    t.mock.method(console, 'warn', () => {})
    const paths = []
    game.resourcesLoader.load = async ([[, path]]) =>
    {
        paths.push(path)
        if(path !== proPath) throw new Error('missing YU7')
        return {vehicle: {scene: proFixture()}}
    }
    assert.equal(manager.current, yu7)
    await manager.initial()
    assert.equal(manager.current, su7Pro)
    assert.equal(preferences.get(storageKey), yu7.id)
    assert.deepEqual(paths, [ 'vehicle/xiaomi-yu7-2025.glb?cb=2', proPath ])
    await assert.rejects(manager.select(yu7), /missing YU7/)
    assert.equal(manager.current, su7Pro)
})

test('browse and driving share the validated YU7 rig; the hot switch commits before an async turn', async t =>
{
    const { manager, game, scene, paths } = fixture(t, su7Ultra.id)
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

test('Choosing SU7 Pro from another car retains its donor rear wing', async t =>
{
    const { manager, game, scene, preferences } = fixture(t, su7Ultra.id)
    const raw = proFixture()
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
