import { classicSpawns } from '../sources/maps/classic/spawns.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Respawns } from '../sources/Game/Respawns.js'
import { MapManager } from '../sources/world/map/MapManager.ts'
import { classicManifest } from '../sources/maps/classic/manifest.ts'
import { classicResources } from '../sources/maps/classic/resources.js'
import { sharedResources } from '../sources/Game/sharedResources.js'

function fixture(manifest = classicManifest) {
    const manager = new MapManager(manifest.id)
    const adapter = {
        manifest, resources: classicResources,
        mount(world, vehicle) { world.vehicle = vehicle },
        reset(world) { world.vehicle = null }
    }
    manager.register(adapter)
    return { manager, adapter }
}

test('classic map resolves every minimap pin and preserves unlisted spawns', async () => {
    const { manager } = fixture()
    assert.equal(manager.select().manifest.id, 'classic')
    const url = new URL('../static/respawns/respawnsReferences.glb', import.meta.url)
    const bytes = await readFile(url)
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
    const spawns = classicSpawns(scene.children, classicManifest.defaultSpawn)
    manager.validateSpawns(spawns)
    assert.equal(spawns.getDefault().position.y, 4)
    assert.equal(spawns.getDefault().name, "landing")
    assert.equal(spawns.getByName('westBridge'), undefined)
    assert.equal(classicSpawns(scene.children, 'ridge').getDefault().name, 'ridge')
    assert.equal(spawns.canVisit('landing'), true)
    for(const name of ['ridge', 'town']) {
        assert.equal(spawns.canVisit(name), false)
        assert.ok(Math.abs(spawns.getClosest(spawns.getByName(name).position).position.x) < 96)
    }
    assert.ok(spawns.getByName('bridge'))
    assert.equal(classicManifest.locations.some(pin => pin.respawnName === 'bridge'), false)
    assert.throws(() => manager.validateSpawns(classicSpawns(scene.children, 'missing')), /override/)
    assert.throws(() => manager.mount({}, {}), /Validate/)
})

test('new maps preserve marker elevation including a zero override', () => {
    const marker = { name: 'respawnHill', position: { x: 3, y: 61, z: 9 }, rotation: { reorder() {}, y: 1 } }
    assert.equal(new Respawns([marker], 'hill').getDefault().position.y, 61)
    assert.equal(new Respawns([marker], 'hill', 0).getDefault().position.y, 0)
    assert.throws(() => new Respawns([marker, marker], 'hill'), /Duplicate/)
})

test('second adapter can be selected and owns mount and reset', () => {
    const { manager, adapter } = fixture()
    assert.throws(() => manager.register(adapter), /Duplicate/)
    assert.throws(() => manager.select('unknown'), /Unknown/)
    const track = { ...adapter, manifest: { ...classicManifest, id: 'track', defaultSpawn: 'start', locations: [] } }
    manager.register(track)
    assert.equal(manager.select('track'), track)
    assert.throws(() => manager.select('classic'), /already selected/)
    assert.throws(() => manager.reset(), /No active/)
    assert.throws(() => manager.validateSpawns({ getByName: () => null }), /Missing spawn start/)
    manager.validateSpawns({ getByName: name => name === 'start', getDefault: () => true })
    const world = {}
    manager.mount(world, 'su7')
    assert.equal(world.vehicle, 'su7')
    assert.throws(() => manager.mount(world, 'default'), /already mounted/)
    manager.reset()
    assert.equal(world.vehicle, null)
})

test('malformed bounds and duplicate locations are rejected at registration', () => {
    assert.throws(() => fixture({ ...classicManifest, bounds: { ...classicManifest.bounds, width: 0 } }), /bounds/)
    assert.throws(() => fixture({ ...classicManifest, locations: Array(2).fill(classicManifest.locations[0]) }), /duplicate/)
})

test('both asset modes preserve keys and reject collisions across batches', () => {
    const { manager } = fixture()
    manager.select('classic')
    const normal = manager.resources(sharedResources(false), false)
    const compact = manager.resources(sharedResources(true), true)
    for (const phase of ['intro', 'world'])
        assert.deepEqual(normal[phase].map(a => a[0]), compact[phase].map(a => a[0]))
    assert.equal(normal.intro.length, 4)
    assert.equal(normal.world.length, 33)
    assert.match(compact.world.find(a => a[0] === 'terrainModel')[1], /-compressed\.glb/)
    assert.equal(compact.world.find(a => a[0] === 'terrainTexture')[2], 'textureKtx')
    assert.throws(() => manager.resources({ intro: [], world: [normal.intro[0]] }, false), /duplicate resource/)
})
