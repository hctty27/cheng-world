import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { CircuitRaceClock } from '../sources/Game/Racing/CircuitRaceClock.js'
import { raceTimingIssue } from '../sources/Game/Racing/raceResult.js'

test('the actual route has eight named gates including the line and a nine-split completed lap', () =>
{
    for(const path of ['areas.glb','areas-compressed.glb'])
    {
        const file = readFileSync(new URL('../static/areas/' + path, import.meta.url))
        const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
        const names = gltf.nodes.filter(node => /^refCheckpoints\.\d+$/.test(node.name)).map(node => node.name).sort()
        assert.deepEqual(names, Array.from({ length: 8 }, (_, i) => 'refCheckpoints.00' + i))
    }
})

test('waiting on the line before green and restarting never contribute checkpoints or page uptime', () =>
{
    let now = 530
    const clock = new CircuitRaceClock(() => now)
    for(let round = 0; round < 2; round++)
    {
        clock.reset()
        now += 35 // No race while the game is open, the car is on the gate and countdown is active.
        assert.equal(clock.checkpoint(), null)
        assert.equal(clock.elapsedTime, 0)
        now += 3
        assert.equal(clock.checkpoint(), null)
        clock.start()
        assert.equal(clock.elapsedTime, 0)
        // A gate visit reads the time of the crossing without needing a timer paint/update.
        const start = now
        const timings = Array.from({ length: 9 }, (_, i) =>
        {
            now = start + (i + 1) * 6.581
            return i === 8 ? clock.finish() : clock.checkpoint()
        })
        assert.deepEqual(timings, Array.from({ length: 9 }, (_, i) => (i + 1) * 6581))
        assert.equal(raceTimingIssue(timings), null)
        assert.equal(clock.elapsedTime * 1000, timings.at(-1))
        now += 3
        assert.equal(clock.checkpoint(), null)
        assert.equal(clock.elapsedTime * 1000, timings.at(-1))
    }
})

test('cancel before starting and backwards frame timestamps do not fabricate timing', () =>
{
    let now = 900
    const clock = new CircuitRaceClock(() => now)
    assert.equal(clock.finish(), null)
    assert.equal(clock.elapsedTime, 0)
    clock.start()
    now += 4.125
    assert.equal(clock.checkpoint(), 4125)
    now -= 2
    assert.equal(clock.checkpoint(), 4125)
    clock.reset()
    assert.equal(clock.finish(), null)
    assert.equal(clock.elapsedTime, 0)
})
