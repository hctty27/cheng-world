import assert from 'node:assert/strict'
import test from 'node:test'
import { daybreakProgress, dayCycleDuration, dayCycleIntervals, dayCycleStops } from '../sources/Game/Cycles/dayCycleTiming.js'
import { smoothstep } from '../sources/Game/utilities/maths.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`)
const [ zero, brightEnd, dusk, deepNightStart, deepNightEnd, dawn, brightStart ] = dayCycleStops.map(([,stop]) => stop)

test('A four-minute day loop is 120 seconds bright, 60 dark, and 30 for each transition', () =>
{
    assert.equal(dayCycleDuration, 240)
    assert.equal(zero, 0)
    assert.deepEqual(dayCycleStops.map(([name]) => name), ['day', 'day', 'dusk', 'night', 'night', 'dawn', 'day'])
    near((1 - brightStart + brightEnd) * dayCycleDuration, 120)
    near((deepNightEnd - deepNightStart) * dayCycleDuration, 60)
    near((deepNightStart - brightEnd) * dayCycleDuration, 30)
    near((brightStart - deepNightEnd) * dayCycleDuration, 30)
    near(dusk - brightEnd, deepNightStart - dusk)
    near(dawn - deepNightEnd, brightStart - dawn)
})

test('Night effects and mini-games retain their original lighting stages', () =>
{
    const [night, deepNight] = dayCycleIntervals
    assert.deepEqual(deepNight, { name: 'deepNight', start: .35, end: .6 })
    near(night.start, dusk)
    near(smoothstep(night.end, deepNightEnd, dawn), smoothstep(.7, .60, .8))
    near(smoothstep(daybreakProgress(.5), dawn, brightStart), smoothstep(.85, .8, .9))
    near(smoothstep(daybreakProgress(.7), dawn, brightStart), smoothstep(.87, .8, .9))
})
