import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeWorldSeasons, loadWorldSeasons } from '../sources/Game/World/WorldSeasons.js'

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

test('loads explicit off without fallback and keeps that setting if the network fails', async () =>
{
    const stored = new Map()
    const storage = { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) }
    const race = 'wss://api.example/race'
    const fetcher = async (url, options) =>
    {
        assert.equal(url, 'https://api.example/api/world-season')
        assert.equal(options.credentials, 'omit')
        return { ok: true, json: async () => ({ enabled: false, from: '12-01', through: '12-31' }) }
    }
    assert.deepEqual(await loadWorldSeasons(undefined, race, { fetcher, storage }), [])
    assert.deepEqual(await loadWorldSeasons(undefined, race, { fetcher: async () => { throw new Error('offline') }, storage }), [])
    assert.deepEqual(await loadWorldSeasons(undefined, 'wss://other.example/race', { fetcher: async () => ({ ok: false }), storage }), [
        { id: 'riversideChristmas', from: '12-01', through: '12-31' }
    ])
})

test('custom recurring dates control the actual Beijing visibility window', async () =>
{
    const fetcher = async () => ({ ok: true, json: async () => ({ enabled: true, from: '12-29', through: '01-04' }) })
    const schedule = await loadWorldSeasons('https://api.example/api/projects', undefined, { fetcher })
    assert.deepEqual(activeWorldSeasons(new Date('2026-12-28T15:59:59Z'), schedule), [])
    assert.deepEqual(activeWorldSeasons(new Date('2026-12-28T16:00:00Z'), schedule), ['riversideChristmas'])
    assert.deepEqual(activeWorldSeasons(new Date('2026-12-31T16:00:00Z'), schedule), ['riversideChristmas'])
    assert.deepEqual(activeWorldSeasons(new Date('2027-01-04T16:00:00Z'), schedule), [])
})

test('rejects malformed server dates and safely falls back when settings cannot be loaded', async () =>
{
    for(const payload of [{ enabled: 'false', from: '12-01', through: '12-31' }, { enabled: false, from: '02-30', through: '12-31' }])
    {
        const result = await loadWorldSeasons(undefined, 'wss://api.example/race', {
            fetcher: async () => ({ ok: true, json: async () => payload }),
            storage: { getItem: () => 'bad json', setItem: () => assert.fail('invalid settings must not be saved') }
        })
        assert.deepEqual(activeWorldSeasons(new Date('2026-12-15T00:00Z'), result), ['riversideChristmas'])
    }
})
