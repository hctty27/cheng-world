import test from 'node:test'
import assert from 'node:assert/strict'
import { VisitorLog, visitorTrackingAllowed } from '../sources/Game/VisitorLog.js'

const token = `v1.${'a'.repeat(22)}.${'b'.repeat(43)}`

function fixture(t)
{
    class Doc extends EventTarget { hidden = false }
    const doc = new Doc(), records = [], values = new Map()
    let now = 0
    const visit = new VisitorLog({ player: {} }, 'https://api.hcsi.cc/api/visits', {
        doc, clock: () => now,
        storage: { getItem: name => values.get(name), setItem: (name, value) => values.set(name, value) },
        fetcher: async (_, request) => {
            assert.equal(request.credentials, 'omit')
            records.push(JSON.parse(request.body))
            return { ok: true, status: 200, json: async () => ({ token }) }
        }
    })
    t.after(() => visit.dispose())
    return { visit, doc, records, values, at: value => { now = value } }
}

test('Visits count before driving; activity stops in hidden and idle tabs', async t =>
{
    const { visit, doc, records, at } = fixture(t)
    await visit.queue
    assert.deepEqual(records, [{ phase: 'open', token: '' }])
    await visit.startDriving()
    at(30000)
    await visit.pulse()
    assert.deepEqual(records.slice(1), [{ phase: 'drive', token }, { phase: 'active', token }])
    at(60000)
    await visit.pulse()
    assert.equal(records.length, 3)
    doc.hidden = true
    doc.dispatchEvent(new Event('visibilitychange'))
    doc.dispatchEvent(new Event('pointerdown'))
    await visit.pulse()
    assert.equal(records.length, 3)
    doc.hidden = false
    doc.dispatchEvent(new Event('visibilitychange'))
    await visit.pulse()
    assert.equal(records.length, 3)
    doc.dispatchEvent(new Event('pointerdown'))
    await visit.pulse()
    assert.equal(records.at(-1).phase, 'drive')
})

test('Opt-out signals skip visit logging in the browser', () =>
{
    assert.equal(visitorTrackingAllowed({ globalPrivacyControl: true }), false)
    assert.equal(visitorTrackingAllowed({ doNotTrack: '1' }), false)
    assert.equal(visitorTrackingAllowed({ doNotTrack: '0' }), true)
})

// Chromium rejects Window.fetch when it is called with an arbitrary receiver.
test('Default transport invokes fetch on the browser global, not the logger instance', async t =>
{
    let correctReceiver = false
    t.mock.method(globalThis, 'fetch', function()
    {
        correctReceiver = this === globalThis
        if(!correctReceiver) throw new TypeError('Illegal invocation')
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ token }) })
    })
    const doc = new EventTarget()
    doc.hidden = false
    const visit = new VisitorLog({}, 'https://api.hcsi.cc/api/visits', { doc })
    t.after(() => visit.dispose())
    assert.equal(await visit.queue, true)
    assert.equal(correctReceiver, true)
})
