import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMapProjection } from '../sources/world/map/MapProjection.ts'

const classic = { centerX: 0, centerZ: 0, width: 192, depth: 192 }

test('classic markers preserve normalized positions and clamp at every edge', () => {
    const project = createMapProjection(classic)
    const expected = value => Math.min(1, Math.max(0, value / 192 + 0.5))
    for (const x of [-150, -96, -48, 0, 0.25, 96, 150]) {
        for (const z of [-100, -96, 0, 48, 96, 100]) {
            const point = { x: expected(x), y: expected(z) }
            assert.deepEqual(project({ x, y: 4, z }), point)
            assert.deepEqual(project({ x, y: z }), point)
        }
    }
})

test('offset rectangular maps scale the axes independently', () => {
    const project = createMapProjection({ centerX: 100, centerZ: -20, width: 800, depth: 400 })
    assert.deepEqual(project({ x: 300, z: -120 }), { x: 0.75, y: 0.25 })
})

test('invalid bounds fail before rendering any markers', () => {
    for (const invalid of [{ width: 0 }, { depth: -1 }, { centerZ: NaN }, { width: Infinity }])
        assert.throws(() => createMapProjection({ ...classic, ...invalid }), RangeError)
})
