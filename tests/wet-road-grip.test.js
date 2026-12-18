import assert from 'node:assert/strict'
import test from 'node:test'
import { updateRoadWetness, wetRoadSpeedWeight } from '../sources/Game/Physics/wetRoadGrip.js'

const weather = (rain, snow = 0) => ({ rain: { value: rain }, snow: { value: snow } })

function run(from, conditions, seconds, hz = 30)
{
    for(let i = 0; i < seconds * hz; i++)
        from = updateRoadWetness(from, conditions, 1 / hz)
    return from
}

test('wetness builds gradually in rain and persists while drying', () =>
{
    const initial = run(0, weather(.6), 1)
    assert.ok(initial > 0 && initial < .2)
    const wetted = run(initial, weather(.6), 20)
    assert.ok(wetted > .9 && wetted < 1)
    const drying = run(wetted, weather(0), 8)
    assert.ok(drying < wetted && drying > .6)
    assert.ok(run(drying, weather(0), 70) < .09)
    assert.equal(run(drying, weather(0), 360), 0)
    assert.equal(run(wetted, weather(0), 0), wetted)
})

test('weak drizzle and snow alone are dry; mixed precipitation contributes less than rain alone', () =>
{
    assert.equal(run(0, undefined, 10), 0)
    assert.equal(run(0, weather(.03), 100), 0)
    assert.equal(run(0, weather(.75, 1), 100), 0)
    const moderate = run(0, weather(.17), 20)
    assert.ok(moderate > .25 && moderate < .55)
    assert.ok(run(0, weather(.35, .25), 20) < run(0, weather(.35), 20) * .35)
})

test('fixed time step changes do not change wetness in stable weather', () =>
{
    const sample = hz => run(run(0, weather(.25), 15, hz), weather(.01), 9, hz)
    for(const hz of [60, 120])
        assert.ok(Math.abs(sample(hz) - sample(30)) < 1e-12)
    assert.equal(wetRoadSpeedWeight(1, 2), 0)
    assert.equal(wetRoadSpeedWeight(0, 100), 0)
    assert.equal(wetRoadSpeedWeight(1, 9), 1)
})
