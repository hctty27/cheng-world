import assert from 'node:assert/strict'
import test from 'node:test'
import { raceResultPresentation } from '../sources/Game/Racing/raceResult.js'

const complete = { seconds: 53.9, timings: [11, 8000, 16000, 23000, 29000, 35000, 41000, 49000, 53900] }
const online = { connected: true, verified: true, scores: [], maxTime: 0 }

test('a local result has actionable explanations whether the board is offline or a nonce is missing', () =>
{
    assert.deepEqual(raceResultPresentation(complete, { ...online, connected: false, verified: false }),
        { form: false, status: 'circuit.finishOffline' })
    assert.deepEqual(raceResultPresentation(complete, { ...online, verified: false }),
        { form: false, status: 'circuit.finishUnverified' })
    assert.deepEqual(raceResultPresentation({ ...complete, timings: complete.timings.slice(1) }, online),
        { form: false, status: 'circuit.finishUnverified' })
})

test('the manual submit form opens only for a verified eligible score, and survives a transient empty board', () =>
{
    assert.deepEqual(raceResultPresentation(complete, online), { form: true, status: null })
    assert.deepEqual(raceResultPresentation(complete, { ...online, scores: null }), { form: true, status: null })
    assert.deepEqual(raceResultPresentation(complete, { ...online, scores: Array(10), maxTime: 50000 }),
        { form: false, status: 'circuit.missed' })
})

test('unconfirmed attempts get a distinct reconnection message and ACK remains visible on reopening', () =>
{
    assert.deepEqual(raceResultPresentation({ ...complete, submission: 'unknown' }, online),
        { form: true, status: 'circuit.saveUnknown' })
    assert.deepEqual(raceResultPresentation({ ...complete, submission: 'unknown' }, { ...online, verified: false }),
        { form: false, status: 'circuit.finishUnconfirmed' })
    assert.deepEqual(raceResultPresentation({ ...complete, submission: 'saved' }, { ...online, connected: false }),
        { form: false, status: 'circuit.saved' })
})
