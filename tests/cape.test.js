import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRoad, manifest, stations, rails } from '../sources/maps/cape/layout.ts'
import { terrain } from '../sources/maps/cape/landscape.js'
import { createMapProjection } from '../sources/world/map/MapProjection.ts'

import { sea, paving } from '../sources/maps/cape/materials.js'
import { releaseAssets } from '../sources/engine/resources/releaseAssets.js'
import { district, districtMesh, streets, entrance, parked, stalls } from '../sources/maps/cape/town.ts'

const road = buildRoad()

test('Cape Bay starts point down the right lane with clearance and a unique map label', () => {
    const points = stations(road)
    const project = createMapProjection(manifest.bounds)
    assert.equal(points[0].id, manifest.defaultSpawn)
    assert.equal(new Set(points.map((p) => p.id)).size, 5)
    for (const { position, yaw, index } of points) {
        const height = road.heightAt(position)
        assert.ok(Math.abs(position.y - height - 1.45) < 0.1)
        const a = road.centers[index],
            b = road.centers[(index + 1) % road.centers.length]
        assert.ok((b.x - a.x) * Math.cos(yaw) - (b.z - a.z) * Math.sin(yaw) > 1.5)
        const { x, y } = project(position)
        assert.ok(x > 0 && x < 1 && y > 0 && y < 1)
    }
})

test('Cape Bay terrain stays under the driving surface and guardrails open only at the two junctions', () => {
    const grid = terrain(road)
    road.centers.forEach((center, i) => {
        for (const offset of [-5, -2.5, 0, 2.5, 5]) {
            const p = center.clone().addScaledVector(road.normals[i], offset)
            assert.ok(grid.sample(p.x, p.z) < p.y, 'terrain intersects road at ' + i)
        }
    })
    for (const rail of rails(road)) {
        const edges = new Set()
        for (let i = 0; i < rail.indices.length; i += 6) edges.add(rail.indices[i] / 2)
        road.centers.forEach((p, i) => {
            const q = road.centers[(i + 1) % road.centers.length]
            const gap = entrance((p.x + q.x) / 2, (p.z + q.z) / 2, 0.48)
            assert.equal(edges.has(i), !gap)
            if (gap) {
                assert.equal(p.z, 114)
                assert.equal(p.y, 4)
            }
        })
        assert.ok(edges.size < road.centers.length)
        const end = 2 * road.centers.length - 2
        assert.deepEqual([...rail.indices.slice(-6)], [end, end + 1, 0, 0, end + 1, 1])
    }
})

test('Cape Bay parking requires a stationary, aligned car inside a marked bay', () => {
    assert.equal(stalls.length, 16)
    assert.equal(district(-90, 62), null)
    for (const { x, z } of stalls) {
        assert.equal(district(x, z), '帆影港停车场')
        assert.ok(parked(x, z, 0, 1))
        assert.ok(parked(x, z, 0, -1))
        assert.ok(!parked(x, z, 1, 1))
        assert.ok(!parked(x, z, 0, 0))
        assert.ok(!parked(x + 2, z, 0, 1))
        assert.ok(!parked(x, z - 3, 0, 1))
    }
})

test('Cape Bay asphalt follows both Rapier decks with continuous world coordinates', () => {
    const mesh = paving(road)
    const { position, uv } = mesh.geometry.attributes
    assert.deepEqual(position.array.slice(0, road.vertices.length), road.vertices)
    assert.deepEqual(
        position.array.slice(road.vertices.length),
        districtMesh().vertices.slice(0, streets.length * 12)
    )
    for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(uv.getX(i) * 13 - position.getX(i)) < 0.0001)
        assert.ok(Math.abs(uv.getY(i) * 13 - position.getZ(i)) < 0.0001)
    }
    assert.ok(releaseAssets([mesh]) > 0)
})

test('Cape Bay shore follows the terrain, with static buffers and disposable ripple texture', () => {
    const grid = terrain(road)
    const { mesh, update } = sea(grid)
    const { position, seaDepth } = mesh.geometry.attributes
    assert.deepEqual(mesh.geometry.index.array, grid.indices)
    for (let i = 0; i < position.count; i++) {
        const [x, y, z] = grid.vertices.subarray(3 * i, 3 * i + 3)
        assert.equal(position.getY(i), 0)
        assert.equal(seaDepth.getX(i), -y)
        if (position.getX(i) !== x || position.getZ(i) !== z) assert.ok(y < -4)
    }
    const version = position.version
    update(1)
    update(2)
    assert.equal(position.version, version)
    let disposed = false
    mesh.material.map.addEventListener('dispose', () => (disposed = true))
    releaseAssets([mesh])
    assert.equal(disposed, true)
})
