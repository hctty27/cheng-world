import assert from 'node:assert/strict'
import test from 'node:test'
import msgpack from 'msgpack-lite'
import { WhispersClient, approvedWhispers, cleanWhisper, whisperPosition, whisperSocketUrl } from '../sources/Game/Social/WhispersClient.js'
import { reconcileWhisperSlots } from '../sources/Game/Social/whisperSlots.js'

const opaque = n => String(n).padStart(22, 'a')
const row = (n, patch = {}) => ({ id: opaque(n), createdAt: 1797523200000 + n,
    position: [n, 1, 0], countryCode: '', message: '地图留言', ...patch })
const init = rows => ({ type: 'whispersInit', token: 'signed-token', whispers: rows })
const draft = { message: '申请审核', countryCode: 'cn', position: [2, 1, -8] }

class Socket
{
    constructor(url) { this.url = url; this.readyState = 0; this.sent = [] }
    open() { this.readyState = 1; this.onopen?.() }
    close() { this.readyState = 3; this.onclose?.() }
    send(bytes) { this.sent.push(msgpack.decode(bytes)) }
    receive(data) { this.onmessage?.({ data: new Uint8Array(msgpack.encode(data)).buffer }) }
}

function make(t, url = 'wss://example.invalid/whispers')
{
    let next = 0
    const client = new WhispersClient(url, { Socket, createId: () => 'id-' + ++next })
    t.after(() => client.dispose())
    return client
}

test('the dedicated route is optional and uses secure WS except explicit development loopback', t =>
{
    assert.equal(whisperSocketUrl(''), null)
    assert.equal(whisperSocketUrl('wss://username:password@example.invalid/whispers'), null)
    assert.equal(whisperSocketUrl('ws://example.invalid/whispers', true), null)
    assert.equal(whisperSocketUrl('ws://127.0.0.1:4263/whispers'), null)
    assert.equal(whisperSocketUrl('ws://127.0.0.1:4263/whispers', true), 'ws://127.0.0.1:4263/whispers')
    const client = make(t, '')
    client.start()
    assert.equal(client.socket, undefined)
    assert.equal(client.online, false)
})

test('localized draft sanitizing is code-point limited and rows accept only bounded, valid public data', () =>
{
    assert.equal(cleanWhisper(' 你好😊 '), '你好')
    assert.equal(cleanWhisper('𠀀'.repeat(31)), '𠀀'.repeat(30))
    assert.equal(cleanWhisper('安全\n文字'), '安全文字')
    assert.equal(whisperPosition([-96,-8,96]), true)
    assert.equal(whisperPosition([0,25,0]), false)
    assert.equal(whisperPosition([0,1,'0']), false)
    const plain = row(1, { message: '<b>纯文字</b>' })
    assert.deepEqual(approvedWhispers([plain,plain]), [plain])
    assert.equal(approvedWhispers([row(1, { status: 'pending' })]), null)
    assert.equal(approvedWhispers([row(1, { position: [NaN, 1, 0] })]), null)
    assert.equal(approvedWhispers([row(1, { message: 'x'.repeat(31) })]), null)
    assert.equal(approvedWhispers(Array.from({ length: 31 }, (_, i) => row(i))), null)
})

test('a pending ACK never publishes a map whisper; only approved snapshot replaces the canvas rows', async t =>
{
    const client = make(t)
    const snapshots = []
    let readErrors = 0
    client.events.on('snapshot', value => snapshots.push(value))
    client.events.on('readError', () => readErrors++)
    client.start()
    const socket = client.socket
    socket.open()
    assert.deepEqual(socket.sent[0], { type: 'whispersHello' })
    socket.receive(init([row(0)]))
    const pending = client.submit(draft)
    const insert = socket.sent.at(-1)
    assert.deepEqual(insert, { type: 'whispersInsert', requestId: 'id-1', ...draft })
    socket.receive({ type: 'whispersAck', ok: true, requestId: 'wrong', status: 'pending', id: opaque(2) })
    assert.equal(client.busy, true)
    socket.receive({ type: 'whispersAck', ok: true, requestId: 'id-1', status: 'pending', id: opaque(2) })
    assert.deepEqual(await pending, { status: 'pending', id: opaque(2) })
    assert.deepEqual(snapshots, [[row(0)]])
    socket.receive({ type: 'whispersSnapshot', whispers: [row(2, { status: 'pending' })] })
    assert.equal(readErrors, 1)
    assert.equal(snapshots.length, 1)
    socket.receive({ type: 'whispersSnapshot', whispers: [row(2), row(2)] })
    socket.receive({ type: 'whispersSnapshot', whispers: [] })
    assert.deepEqual(snapshots, [[row(0)], [row(2)], []])
})

test('reconnect preserves an unconfirmed re-submission ID, original location and review wording', async t =>
{
    const client = make(t)
    client.start()
    client.socket.open()
    client.socket.receive(init([]))
    const first = client.submit(draft)
    const originalPayload = client.socket.sent.at(-1)
    client.socket.close()
    assert.deepEqual(await first, { status: 'unknown' })
    assert.equal(client.online, false)
    clearTimeout(client.reconnect)
    client.reconnect = null
    client.start()
    client.socket.open()
    assert.deepEqual(client.socket.sent[0], { type: 'whispersHello', token: 'signed-token' })
    client.socket.receive(init([]))
    const second = client.submit({ ...draft, position: [96, 5, 55] })
    assert.deepEqual(client.socket.sent.at(-1), originalPayload)
    client.socket.receive({ type: 'whispersAck', requestId: 'id-1', ok: false, error: 'already_pending' })
    assert.deepEqual(await second, { status: 'rejected', code: 'already_pending' })
    assert.equal(client.busy, false)
})

test('reconciling full snapshots frees removed slots before accepting the 30th message marker and does not reanimate matches', () =>
{
    const slots = Array.from({ length: 30 }, () => ({ available: true }))
    let turns = []
    function apply(records)
    {
        reconcileWhisperSlots(slots, records,
            item => { turns.push(['drop', item.id]); item.available = true },
            (item, data, reveal) =>
            {
                turns.push([reveal ? 'reveal' : 'update', data.id])
                Object.assign(item, data, { available: false, position: { x: data.position[0], y: data.position[1], z: data.position[2] } })
            })
    }
    apply(slots.map((_, i) => row(i)))
    assert.equal(turns.length, 30)
    turns = []
    apply(slots.map((_, i) => row(i)))
    assert.deepEqual(turns, [])
    apply(Array.from({ length: 30 }, (_, i) => row(i+1)))
    assert.deepEqual(turns, [['drop', opaque(0)], ['reveal', opaque(30)]])
    turns = []
    apply(Array.from({ length: 30 }, (_, i) => row(i+1, i === 2 ? { message: 'Updated' } : undefined)))
    assert.deepEqual(turns, [['update', opaque(3)]])
    assert.equal(slots.filter(slot => !slot.available).length, 30)
})
