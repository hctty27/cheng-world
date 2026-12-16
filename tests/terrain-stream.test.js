import test from 'node:test'
import assert from 'node:assert/strict'
import { HeightGrid } from '../sources/world/terrain/HeightGrid.ts'
import { ChunkStream } from '../sources/world/chunks/ChunkStream.ts'
import { terrainTile, buildRoad, spawn, checkpoints } from '../sources/maps/test-track/layout.js'

test('height grid follows the mesh diagonal, handles edges and rejects invalid samples', () => {
    const grid = new HeightGrid(-1,-1,2,1,(x,z) => x === 1 && z === 1 ? 8 : 0)
    assert.equal(grid.sample(0,0),0)
    assert.equal(grid.sample(0.5,0.5),4)
    assert.equal(grid.sample(1,1),8)
    assert.equal(grid.sample(-1.1,0),undefined)
    assert.throws(() => new HeightGrid(0,0,1,0,() => 0))
    assert.throws(() => new HeightGrid(0,0,1,1,() => NaN))
})

test('near and far terrain agree across seams, including negative chunks', () => {
    const near = terrainTile(-4,3,'near'), far = terrainTile(-3,3,'far')
    for (let z = 192; z <= 256; z++)
        assert.ok(Math.abs(near.sample(-192,z) - far.sample(-192,z)) < 1e-5)
})

test('spline closes, separates decks and supports every checkpoint', () => {
    const road = buildRoad()
    assert.equal(road.indices.at(-1),1)
    assert.ok(road.heightAt({x:0,y:9,z:0}) > 7.9)
    assert.equal(road.heightAt({x:0,y:1,z:0}),0)
    assert.equal(road.heightAt({x:45,y:2,z:45}),undefined)
    for (const checkpoint of checkpoints) assert.ok(Number.isFinite(spawn(road,checkpoint).position.y))
})

test('preload precedes eviction, failed builds roll back and disposal releases all tiles', () => {
    let live = 0, fail = false
    const stream = new ChunkStream(64,(x,z,detail) => {
        if (fail && x === 9) throw new Error('fixture')
        live++
        return {detail, dispose() { live-- }}
    })
    stream.update(-1,0,40,0)
    assert.equal(stream.at(65,0).detail,'near')
    assert.equal(stream.at(130,0).detail,'far')
    assert.equal(live,49)
    const previous = stream.at(-1,0)
    fail = true
    assert.throws(() => stream.update(640,0), /fixture/)
    assert.equal(stream.at(-1,0),previous)
    assert.equal(live,49)
    fail = false
    for (let x = 0; x < 1000; x += 31) stream.update(x,0,40,0)
    assert.equal(live,49)
    assert.equal(stream.at(-1,0),undefined)
    stream.dispose()
    stream.dispose()
    assert.equal(live,0)
})
