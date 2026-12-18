import assert from 'node:assert/strict'
import test from 'node:test'
import msgpack from 'msgpack-lite'
import { RaceLeaderboardClient, raceLeaderboardPacket, raceSocketUrl } from '../sources/Game/Racing/RaceLeaderboardClient.js'

const track = 'circuit-main', ultra = 'xiaomi-su7-ultra', yu7 = 'xiaomi-yu7-2025'
const epoch = Date.UTC(2026, 11, 17, 16)
const scores = [['AAA','cn',20123]]
const splits = [0,2500,5000,7500,10000,12500,15000,17500,20123]

class Socket
{
    constructor(url) { this.readyState = 0; this.url = url; this.sent = [] }
    open() { this.readyState = 1; this.onopen?.() }
    close() { this.readyState = 3; this.onclose?.() }
    send(bytes) { this.sent.push(msgpack.decode(bytes)) }
    receive(data)
    {
        const bytes = new Uint8Array(msgpack.encode(data))
        this.onmessage?.({ data: bytes.buffer })
    }
}

function make(t, url = 'wss://example.invalid/races', options = {})
{
    const client = new RaceLeaderboardClient(url, { Socket, ...options })
    t.after(() => client.dispose())
    return client
}

function board(car = ultra, type = 'circuitInit')
{
    return { type, car, track, token: 'mock-signed-token', circuitResetTime: epoch, circuitLeaderboard: scores }
}

test('race socket is opt-in and requires WSS except local development', t =>
{
    assert.equal(raceSocketUrl(''), null)
    assert.equal(raceSocketUrl('ws://example.invalid/races', true), null)
    assert.equal(raceSocketUrl('ws://127.0.0.1:8080/ws'), null)
    assert.equal(raceSocketUrl('ws://127.0.0.1:8080/ws', true), 'ws://127.0.0.1:8080/ws')
    assert.equal(raceSocketUrl('wss://name:secret@example.invalid/ws'), null)
    assert.equal(raceSocketUrl('wss://example.invalid/ws#junk'), null)
    const local = make(t, '')
    local.setCar(ultra)
    assert.equal(local.socket, undefined)
    assert.equal(local.available, false)
    assert.equal(local.beginRun(), null)
})

test('leaderboard rows are validated before rendering; malformed records do not become visible', t =>
{
    const client = make(t)
    client.setCar(ultra)
    const socket = client.socket
    socket.open()
    assert.deepEqual(socket.sent.at(-1), { type: 'circuitHello', track, car: ultra })
    socket.receive({ ...board(), circuitLeaderboard: [['?','cn',12345]] })
    assert.equal(client.available, false)
    assert.equal(raceLeaderboardPacket({ ...board(), circuitLeaderboard: [['AAA','CN',12]] }), null)
    socket.receive(board())
    assert.equal(client.available, true)
    assert.deepEqual(client.table, { scores, resetTime: epoch })
    socket.receive({ ...board(ultra, 'circuitUpdate'), circuitLeaderboard: [['ABC','us','100']] })
    assert.deepEqual(client.table.scores, scores)
})

test('start and submit require matching scoped responses; no success before a valid ACK', async t =>
{
    const client = make(t)
    client.setCar(ultra)
    const socket = client.socket
    socket.open()
    socket.receive(board())
    const run = client.beginRun()
    assert.deepEqual(socket.sent.at(-1), { type: 'circuitRunStart', track, car: ultra, requestId: run.requestId })
    socket.receive({ type: 'circuitRun', track, car: ultra, requestId: 'wrong', nonce: 'stale' })
    assert.equal(client.canSubmit(run), false)
    socket.receive({ type: 'circuitRun', track, car: ultra, requestId: run.requestId, nonce: 'right' })
    assert.equal(client.canSubmit(run), true)
    assert.equal(await client.submit(run, 'AAA', '', splits.slice(1)), 'rejected')
    let result
    const pending = client.submit(run, 'AAA', '', splits).then(value => { result = value })
    const sent = socket.sent.at(-1)
    assert.deepEqual(sent, { type: 'circuitInsert', requestId: sent.requestId, track,
        car: ultra, nonce: 'right', tag: 'AAA', countryCode: '', duration: 20123, checkpointTimings: splits })
    assert.equal(client.canSubmit(run), false)
    socket.receive({ type: 'circuitAck', track, car: yu7, requestId: sent.requestId, ok: true })
    socket.receive({ type: 'circuitAck', track, car: ultra, requestId: 'stale', ok: true })
    await Promise.resolve()
    assert.equal(result, undefined)
    socket.receive({ type: 'circuitAck', track, car: ultra, requestId: sent.requestId, ok: true })
    await pending
    assert.equal(result, 'saved')
    assert.equal(client.canSubmit(run), false)
})

test('changing car re-scopes scores and rejects stale run replies; disconnect invalidates its run', async t =>
{
    const client = make(t)
    client.setCar(ultra)
    const socket = client.socket
    socket.open()
    client.setCar(yu7)
    socket.receive(board(ultra))
    assert.deepEqual(socket.sent.at(-1), { type: 'circuitRead', track, car: yu7 })
    assert.equal(client.available, false)
    socket.receive(board(ultra, 'circuitUpdate'))
    assert.equal(client.available, false)
    socket.receive(board(yu7, 'circuitUpdate'))
    const run = client.beginRun()
    socket.receive({ type: 'circuitRun', track, car: yu7, requestId: run.requestId, nonce: 'nonce' })
    const pending = client.submit(run, 'AAA', '', splits)
    socket.close()
    assert.equal(await pending, 'unknown')
    assert.equal(client.available, false)
    assert.equal(client.canSubmit(run), false)
    assert.ok(client.reconnect)
})

test('midnight clears yesterday’s rows and refreshes the active car without resetting a live run', t =>
{
    const midnight = epoch + 86400000
    let now = midnight - 500
    const client = make(t, undefined, { now: () => now })
    client.setCar(ultra)
    const socket = client.socket
    socket.open()
    socket.receive(board())
    const run = client.beginRun()
    socket.receive({ type: 'circuitRun', track, car: ultra, requestId: run.requestId, nonce: 'live' })
    client.refreshDay()
    assert.equal(socket.sent.at(-1).type, 'circuitRunStart')
    now = midnight + 500
    client.refreshDay()
    assert.equal(client.available, false)
    assert.deepEqual(socket.sent.at(-1), { type: 'circuitRead', track, car: ultra })
    socket.receive({ ...board(ultra, 'circuitUpdate'), circuitResetTime: midnight, circuitLeaderboard: [] })
    assert.equal(client.available, true)
    assert.equal(client.canSubmit(run), true)
    assert.deepEqual(client.table, { resetTime: midnight, scores: [] })
})

test('an ambiguous submit retry reuses its request ID; explicit failure is not success', async t =>
{
    const client = make(t)
    client.setCar(ultra)
    const socket = client.socket
    socket.open()
    socket.receive(board())
    const run = client.beginRun()
    socket.receive({ type: 'circuitRun', track, car: ultra, requestId: run.requestId, nonce: 'live' })
    const pending = client.submit(run, 'AAA', 'cn', splits)
    const first = socket.sent.at(-1)
    client.finishPending('unknown')
    assert.equal(await pending, 'unknown')
    const retried = client.submit(run, 'AAA', 'cn', splits)
    assert.deepEqual(socket.sent.at(-1), first)
    socket.receive({ type: 'circuitAck', track, car: ultra, requestId: first.requestId, ok: false, error: 'not_saved' })
    assert.equal(await retried, 'rejected')
    assert.equal(client.canSubmit(run), true)
})

test('race proof can start and submit on an authenticated socket while the board refreshes', t =>
{
    let now = epoch + 4000
    const client = make(t, undefined, { now: () => now })
    client.setCar(ultra)
    const socket = client.socket
    socket.open()
    socket.receive(board())
    now = epoch + 86400000 + 500
    client.refreshDay()
    assert.equal(client.available, false)
    assert.equal(client.connected, true)
    const run = client.beginRun()
    assert.equal(socket.sent.at(-1).type, 'circuitRunStart')
    socket.receive({ type: 'circuitRun', track, car: ultra, requestId: run.requestId, nonce: 'live' })
    assert.equal(client.canSubmit(run), true)
})

test('only a real timer start can queue a run, within the short network registration window', t =>
{
    for(const [ lag, issued ] of [[900, true], [1230, false]])
    {
        let now = epoch + 1000
        const client = make(t, undefined, { now: () => now })
        client.setCar(ultra)
        const socket = client.socket
        socket.open()
        const run = client.beginRun()
        assert.equal(run.sent, false)
        now += lag
        socket.receive(board())
        assert.equal(run.sent, issued)
        assert.equal(socket.sent.some(message => message.type === 'circuitRunStart'), issued)
        assert.equal(client.canSubmit(run), false)
    }
})

test('server-declared expired proof cannot be resubmitted', async t =>
{
    const client = make(t)
    client.setCar(ultra)
    client.socket.open()
    client.socket.receive(board())
    const run = client.beginRun()
    client.socket.receive({ type: 'circuitRun', track, car: ultra, requestId: run.requestId, nonce: 'formerly-live' })
    const pending = client.submit(run, 'ABC', '', splits)
    const last = client.socket.sent.at(-1)
    client.socket.receive({ type: 'circuitAck', track, car: ultra, requestId: last.requestId, ok: false, error: 'invalid_run' })
    assert.equal(await pending, 'rejected')
    assert.equal(client.hasProof(run), false)
    assert.equal(client.canSubmit(run), false)
})
