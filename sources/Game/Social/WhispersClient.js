import msgpack from 'msgpack-lite'
import emojiRegex from 'emoji-regex'
import { v4 as uuid } from 'uuid'
import { Events } from '../Events.js'

export const whisperLimit = 30
const tokenKey = 'cheng-world.whispers-token'
const flagPattern = /^(?:[a-z]{2})?$/
const idPattern = /^[A-Za-z0-9_-]{22}$/
const controls = /[\p{Cc}\p{Cf}\p{Cs}]/u
const bounded = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max

export function whisperSocketUrl(raw, development = false)
{
    try
    {
        if(typeof raw !== 'string' || !raw) return null
        const url = new URL(raw)
        const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
        if(url.username || url.password || url.hash) return null
        return url.protocol === 'wss:' || (development && local && url.protocol === 'ws:') ? url.href : null
    }
    catch { return null }
}

export function cleanWhisper(value, trim = true)
{
    const text = String(value ?? '').replace(emojiRegex(), '').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
    return Array.from(trim ? text.trim() : text).slice(0, whisperLimit).join('')
}

export function whisperPosition(position)
{
    return Array.isArray(position) && position.length === 3 && position.every(Number.isFinite) &&
        Math.abs(position[0]) <= 96 && position[1] >= -8 && position[1] <= 24 && Math.abs(position[2]) <= 96
}

export function approvedWhispers(rows)
{
    if(!Array.isArray(rows) || rows.length > whisperLimit) return null
    const distinct = new Map()
    for(const row of rows)
    {
        if(!row || typeof row.id !== 'string' || !idPattern.test(row.id) ||
            !whisperPosition(row.position) || !Number.isSafeInteger(row.createdAt) || row.createdAt <= 0 ||
            (row.countryCode != null && (typeof row.countryCode !== 'string' || !flagPattern.test(row.countryCode))) ||
            typeof row.message !== 'string' || !row.message.trim() || controls.test(row.message) ||
            Array.from(row.message).length > whisperLimit || (row.status !== undefined && row.status !== 'approved'))
            return null
        if(!distinct.has(row.id))
            distinct.set(row.id, { id: row.id, position: row.position, message: row.message,
                countryCode: row.countryCode ?? '', createdAt: row.createdAt })
    }
    return [...distinct.values()]
}

export class WhispersClient
{
    constructor(raw, { development = false, Socket = globalThis.WebSocket, createId = uuid } = {})
    {
        this.url = whisperSocketUrl(raw, development)
        this.Socket = Socket
        this.createId = createId
        this.events = new Events()
        this.delay = 1000
    }

    get online() { return Boolean(this.authenticated && this.socket?.readyState === 1) }
    get busy() { return Boolean(this.pending) }

    start()
    {
        if(this.disposed || !this.url || !this.Socket || this.socket || this.reconnect) return
        let socket
        try { socket = new this.Socket(this.url) }
        catch { this.scheduleReconnect(); return }
        socket.binaryType = 'arraybuffer'
        this.socket = socket
        this.helloTimeout = setTimeout(() => this.disconnect(socket), 10000)
        socket.onopen = () =>
        {
            if(this.socket !== socket) return
            let token = this.token
            try { token ??= globalThis.localStorage?.getItem(tokenKey) }
            catch { /* Some browser contexts disable storage. */ }
            if(!this.send({ type: 'whispersHello', ...(bounded(token, 512) ? { token } : {}) })) this.disconnect(socket)
        }
        socket.onmessage = ({ data }) =>
        {
            if(this.socket !== socket || !(data instanceof ArrayBuffer) || data.byteLength > 16 * 1024) return
            let packet
            try { packet = msgpack.decode(new Uint8Array(data)) }
            catch { this.events.trigger('readError'); return }
            this.receive(packet)
        }
        socket.onclose = () => this.disconnect(socket)
        socket.onerror = () => this.disconnect(socket)
    }

    receive(packet)
    {
        if(!packet || typeof packet !== 'object') return
        if(packet.type === 'whispersInit' && !this.authenticated)
        {
            const rows = approvedWhispers(packet.whispers)
            if(!rows || !bounded(packet.token, 512))
            {
                this.events.trigger('readError')
                if(this.socket) this.disconnect(this.socket)
                return
            }
            clearTimeout(this.helloTimeout)
            this.authenticated = true
            this.delay = 1000
            // A retry is safe only under the same server-issued identity (including after reconnect).
            if(this.draft && this.token && this.token !== packet.token) this.draft = null
            this.token = packet.token
            try { globalThis.localStorage?.setItem(tokenKey, packet.token) }
            catch { /* Identity still lasts for this page session. */ }
            this.events.trigger('snapshot', [ rows ])
            this.events.trigger('state')
        }
        else if(!this.authenticated) return
        else if(packet.type === 'whispersSnapshot')
        {
            const rows = approvedWhispers(packet.whispers)
            if(!rows) this.events.trigger('readError')
            else this.events.trigger('snapshot', [ rows ])
        }
        else if(packet.type === 'whispersAck')
        {
            if(!this.pending || packet.requestId !== this.pending.requestId || typeof packet.ok !== 'boolean') return
            if(packet.ok && ['pending','approved'].includes(packet.status) && typeof packet.id === 'string' && idPattern.test(packet.id))
                this.complete({ status: packet.status, id: packet.id })
            else if(!packet.ok)
                this.complete({ status: 'rejected', code: bounded(packet.error, 32) ? packet.error : '' })
        }
    }

    submit({ message, countryCode, position })
    {
        if(!this.online || this.busy) return Promise.resolve({ status: 'offline' })
        if(typeof message !== 'string' || message !== cleanWhisper(message) || !message ||
            typeof countryCode !== 'string' || !flagPattern.test(countryCode)) return Promise.resolve({ status: 'rejected' })
        // A retry of the same text and flag keeps its original location and request ID.
        if(this.draft?.message !== message || this.draft?.countryCode !== countryCode)
        {
            if(!whisperPosition(position)) return Promise.resolve({ status: 'position' })
            this.draft = { message, countryCode, position: [...position], requestId: this.createId() }
        }
        return new Promise(resolve =>
        {
            const timeout = setTimeout(() => this.complete({ status: 'unknown' }), 8000)
            this.pending = { requestId: this.draft.requestId, resolve, timeout }
            if(!this.send({ type: 'whispersInsert', ...this.draft })) this.complete({ status: 'unknown' })
            this.events.trigger('state')
        })
    }

    complete(result)
    {
        if(!this.pending) return
        const { resolve, timeout } = this.pending
        this.pending = null
        clearTimeout(timeout)
        if(result.status !== 'unknown' && result.code !== 'unavailable' && result.code !== 'rate_limited') this.draft = null
        resolve(result)
        this.events.trigger('state')
    }

    send(packet)
    {
        if(this.socket?.readyState !== 1) return false
        try { this.socket.send(msgpack.encode(packet)); return true }
        catch { return false }
    }

    disconnect(socket)
    {
        if(socket !== this.socket) return
        clearTimeout(this.helloTimeout)
        this.socket = null
        this.authenticated = false
        this.complete({ status: 'unknown' })
        this.events.trigger('state')
        try { socket.close() }
        catch { /* Already disconnected. */ }
        this.scheduleReconnect()
    }

    scheduleReconnect()
    {
        if(this.disposed || this.reconnect) return
        this.reconnect = setTimeout(() =>
        {
            this.reconnect = null
            this.start()
        }, this.delay)
        this.delay = Math.min(this.delay * 2, 15000)
    }

    dispose()
    {
        this.disposed = true
        clearTimeout(this.reconnect)
        if(this.socket) this.disconnect(this.socket)
    }
}
