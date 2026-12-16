import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRoad, manifest, stations, rails } from '../sources/maps/cape/layout.ts'
import { terrain } from '../sources/maps/cape/landscape.js'
import { createMapProjection } from '../sources/world/map/MapProjection.ts'

const road = buildRoad()

test('Cape Bay starts point down the right lane with clearance and a unique map label', () => {
    const points = stations(road)
    const project = createMapProjection(manifest.bounds)
    assert.equal(points[0].id, manifest.defaultSpawn)
    assert.equal(new Set(points.map(p => p.id)).size, 5)
    for (const { position, yaw, index } of points) {
        const height = road.heightAt(position)
        assert.ok(Math.abs(position.y - height - 1.45) < 0.1)
        const a = road.centers[index], b = road.centers[(index + 1) % road.centers.length]
        assert.ok((b.x - a.x) * Math.cos(yaw) - (b.z - a.z) * Math.sin(yaw) > 1.5)
        const { x, y } = project(position)
        assert.ok(x > 0 && x < 1 && y > 0 && y < 1)
    }
})

test('Cape Bay terrain stays under the driving surface and both rail meshes close', () => {
    const grid = terrain(road)
    road.centers.forEach((center, i) => {
        for (const offset of [-5, -2.5, 0, 2.5, 5]) {
            const p = center.clone().addScaledVector(road.normals[i], offset)
            assert.ok(grid.sample(p.x, p.z) < p.y, 'terrain intersects road at ' + i)
        }
    })
    for (const rail of rails(road)) {
        assert.equal(rail.indices.length, road.centers.length * 6)
        const end = 2 * road.centers.length - 2
        assert.deepEqual([...rail.indices.slice(-6)], [end, end + 1, 0, 0, end + 1, 1])
    }
})
