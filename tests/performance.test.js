import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import { ResourcesLoader } from '../sources/Game/ResourcesLoader.js'
import { releaseAssets } from '../sources/engine/resources/releaseAssets.js'
import { mobileDevice, pixelLimit } from '../sources/engine/core/Performance.ts'
import { makeStream } from '../sources/maps/test-track/scene.js'

test('overlapping batches share a request and retry failed downloads', async () => {
    const loader = new ResourcesLoader()
    let downloads = 0, configured = 0, disposed = 0
    const texture = new T.Texture()
    texture.addEventListener('dispose', () => disposed++)
    loader.loaders.set('texture', { async loadAsync() {
        if (++downloads === 1) throw new Error('offline')
        return texture
    } })
    const file = ['a', 'test.png', 'texture', () => configured++]
    await assert.rejects(loader.load([file]), /offline/)
    const progress = []
    const [first, second] = await Promise.all([
        loader.load([file], (...args) => progress.push(args)), loader.load([file])
    ])
    assert.deepEqual(progress, [[0, 1]])
    assert.equal(first.a, second.a)
    assert.equal((await loader.load([file])).a, texture)
    assert.deepEqual(await loader.load([]), {})
    assert.deepEqual([downloads, configured, loader.pending.size], [2, 1, 0])
    loader.dispose()
    loader.dispose()
    assert.equal(disposed, 1)
    await assert.rejects(loader.load([file]), /disposed/)
})

test('late and misconfigured assets are released without populating the cache', async () => {
    const loader = new ResourcesLoader()
    let released = 0
    loader.loaders.set('texture', { async loadAsync() {
        const texture = new T.Texture()
        texture.addEventListener('dispose', () => released++)
        return texture
    } })
    const file = ['a', 'test.png', 'texture']
    await assert.rejects(loader.load([[...file, () => { throw new Error('config') }]]), /config/)
    const batch = loader.load([file])
    loader.dispose()
    await assert.rejects(batch, /disposed/)
    assert.deepEqual([released, loader.cache.size, loader.pending.size], [2, 0, 0])
})

test('shared GLTF geometry, materials and textures are disposed once', () => {
    const map = new T.Texture()
    const material = new T.MeshStandardMaterial({ map })
    const mesh = new T.Mesh(new T.BoxGeometry(), [material, material])
    assert.equal(releaseAssets([{ scenes: [mesh, mesh.clone()] }, map]), 3)
})

test('revisiting tiles releases every owned resource once and leaves no colliders', () => {
    let bodies = 0
    const world = { createRigidBody() { bodies++ }, createCollider() {}, removeRigidBody() { bodies-- } }
    const RAPIER = {
        RigidBodyDesc: { fixed() {} },
        ColliderDesc: { trimesh() { return this }, setCollisionGroups() { return this }, setFriction() {} }
    }
    const scene = new T.Scene()
    const stream = makeStream({ RAPIER, physics: { world, categories: { floor: 1 } } }, scene)
    const seen = new Map()
    for (const x of [0, 90, 700, -700, 0, 700, 0]) {
        stream.update(x, 0)
        assert.deepEqual([scene.children.length, bodies], [49, 9])
        const live = new Set()
        scene.traverse(node => {
            if (!node.isMesh) return
            live.add(node.geometry).add(node.material)
            if (node.isInstancedMesh) live.add(node)
        })
        for (const resource of live) {
            if (seen.has(resource)) continue
            seen.set(resource, 0)
            resource.addEventListener('dispose', () => seen.set(resource, seen.get(resource) + 1))
        }
        for (const [resource, count] of seen) assert.equal(count, live.has(resource) ? 0 : 1)
    }
    stream.dispose()
    stream.dispose()
    assert.deepEqual([scene.children.length, bodies], [0, 0])
    for (const count of seen.values()) assert.equal(count, 1)
})

test('mobile defaults include touch iPads, with separate quality caps', () => {
    assert.ok(mobileDevice('Macintosh', 5))
    assert.ok(!mobileDevice('Macintosh', 0))
    assert.ok(mobileDevice('Android'))
    assert.deepEqual([pixelLimit(true, true), pixelLimit(true, false),
        pixelLimit(false, true), pixelLimit(false, false)], [1, 1.5, 1.25, 2])
})
