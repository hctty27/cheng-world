import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeWorldSeasons } from '../sources/Game/World/WorldSeasons.js'

const active = iso => activeWorldSeasons(new Date(iso))

test('the entire Christmas installation is scheduled only for December in Beijing', () =>
{
    assert.deepEqual(active('2026-11-30T15:59:59.999Z'), [])
    assert.deepEqual(active('2026-11-30T16:00:00.000Z'), ['riversideChristmas'])
    assert.deepEqual(active('2026-12-31T15:59:59.999Z'), ['riversideChristmas'])
    assert.deepEqual(active('2026-12-31T16:00:00.000Z'), [])
    assert.deepEqual(active('2027-01-12T00:00:00.000Z'), [])
    assert.deepEqual(active('2027-12-12T00:00:00.000Z'), ['riversideChristmas'])
})

test('recurring events can be a day, part of a month, or cross the end of a year', () =>
{
    const schedule = [
        { id: 'singleDay', from: '01-01', through: '01-01' },
        { id: 'week', from: '12-29', through: '01-04' }
    ]
    assert.deepEqual(activeWorldSeasons(new Date('2026-12-28T16:00Z'), schedule), ['week'])
    assert.deepEqual(activeWorldSeasons(new Date('2026-12-31T16:00Z'), schedule), ['singleDay', 'week'])
    assert.deepEqual(activeWorldSeasons(new Date('2027-01-04T16:00Z'), schedule), [])
})
