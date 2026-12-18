import msgpack from 'msgpack-lite'
import { Events } from '../Events.js'

const track = 'circuit-main'
const tokenKey = 'cheng-world.race-token'
const day = 24 * 60 * 60 * 1000
const cars = new Set(['xiaomi-su7-ultra', 'xiaomi-yu7-2025'])
const tagPattern = /^[A-Z0-9]{3}$/
const flagPattern = /^(?:[a-z]{2})?$/
const bounded = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max

export function raceSocketUrl(raw, allowDevelopmentSocket = false)
{
    if(!raw) return null
    try
    {
        const url = new URL(raw)
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        if(url.username || url.password || url.hash) return null
        if(url.protocol === 'wss:' || (allowDevelopmentSocket && local && url.protocol === 'ws:'))
            return url.href
    }
    catch { /* Disabled unless configured with a valid URL. */ }
    return null
}

export function raceLeaderboardPacket(data)
{
    if(!data || data.track !== track || !cars.has(data.car)) return null
    const { circuitResetTime: resetTime, circuitLeaderboard: scores } = data
    if(!Number.isSafeInteger(resetTime) || resetTime <= 0 || !Array.isArray(scores) || scores.length > 10) return null
    if(!scores.every(row => Array.isArray(row) && row.length === 3 &&
        typeof row[0] === 'string' && tagPattern.test(row[0]) &&
        typeof row[1] === 'string' && flagPattern.test(row[1]) &&
        Number.isSafeInteger(row[2]) && row[2] > 0)) return null
    return { resetTime, scores }
}

export class RaceLeaderboardClient
{
    constructor(raw, { allowDevelopmentSocket = false, Socket = globalThis.WebSocket, now = Date.now } = {})
    {
        this.url = raceSocketUrl(raw, allowDevelopmentSocket)
        this.Socket = Socket
        this.events = new Events()
        this.delay = 1000
        this.nextId = 0
        this.now = now
        this.onVisible = () => { if(!globalThis.document?.hidden) this.refreshDay() }
        if(this.url) globalThis.document?.addEventListener('visibilitychange', this.onVisible)
    }

    get available() { return Boolean(this.table && this.socket?.readyState === 1) }

    setCar(car)
    {
        if(this.disposed || !this.url || !cars.has(car) || this.car === car) return
        this.car = car
        this.endRun()
        this.setTable(null)
        if(this.authenticated) this.readTable()
        else if(!this.socket && !this.reconnect) this.connect()
    }

    setTable(table)
    {
        clearTimeout(this.dayTimer)
        this.table = table
        if(table)
        {
            clearTimeout(this.boardTimeout)
            this.dayTimer = setTimeout(() => this.refreshDay(), Math.max(1000, Math.min(day + 250, table.resetTime + day - this.now() + 250)))
        }
        this.events.trigger('table', [ table ])
        this.events.trigger('state')
    }

    refreshDay()
    {
        if(this.disposed || !this.table || this.now() < this.table.resetTime + day) return
        this.setTable(null)
        if(this.authenticated) this.readTable()
    }

    readTable()
    {
        const socket = this.socket
        clearTimeout(this.boardTimeout)
        if(this.send({ type: 'circuitRead' }))
            this.boardTimeout = setTimeout(() => this.resetSocket(socket), 10000)
        else if(socket) this.resetSocket(socket)
    }

    connect()
    {
        if(this.disposed || this.socket || !this.car || !this.Socket) return
        let socket
        try { socket = new this.Socket(this.url) }
        catch { this.scheduleReconnect(); return }
        this.socket = socket
        socket.binaryType = 'arraybuffer'
        this.handshake = setTimeout(() => this.resetSocket(socket), 10000)
        socket.onopen = () =>
        {
            if(socket !== this.socket) return
            this.helloCar = this.car
            let token
            try { token = globalThis.localStorage?.getItem(tokenKey) }
            catch { /* Storage is optional. */ }
            this.send({ type: 'circuitHello', ...(bounded(token, 512) ? { token } : {}) })
        }
        socket.onmessage = message =>
        {
            if(socket !== this.socket || !(message.data instanceof ArrayBuffer) || message.data.byteLength > 16 * 1024) return
            let data
            try { data = msgpack.decode(new Uint8Array(message.data)) }
            catch { return }
            this.receive(data)
        }
        socket.onerror = () => this.resetSocket(socket)
        socket.onclose = () => this.resetSocket(socket)
    }

    resetSocket(socket)
    {
        if(socket !== this.socket) return
        clearTimeout(this.handshake)
        clearTimeout(this.boardTimeout)
        this.socket = null
        this.authenticated = false
        this.endRun()
        this.setTable(null)
        try { socket.close() }
        catch { /* A broken socket is already unusable. */ }
        this.scheduleReconnect()
    }

    scheduleReconnect()
    {
        if(this.disposed || this.reconnect) return
        this.reconnect = setTimeout(() =>
        {
            this.reconnect = null
            this.connect()
        }, this.delay)
        this.delay = Math.min(this.delay * 2, 15000)
    }

    send(payload)
    {
        if(this.socket?.readyState !== 1) return false
        try
        {
            this.socket.send(msgpack.encode({ ...payload, track, car: this.car }))
            return true
        }
        catch { return false }
    }

    receive(data)
    {
        if(!data || data.track !== track) return
        if(data.type === 'circuitInit' && !this.authenticated)
        {
            const table = raceLeaderboardPacket(data)
            if(!table || data.car !== this.helloCar || !bounded(data.token, 512)) return
            clearTimeout(this.handshake)
            this.authenticated = true
            this.delay = 1000
            try { globalThis.localStorage?.setItem(tokenKey, data.token) }
            catch { /* Storage is optional. */ }
            if(data.car === this.car) this.setTable(table)
            else this.readTable()
        }
        else if(!this.authenticated || data.car !== this.car) return
        else if(data.type === 'circuitUpdate')
        {
            const table = raceLeaderboardPacket(data)
            if(table) this.setTable(table)
        }
        else if(data.type === 'circuitRun')
        {
            if(data.requestId !== this.run?.requestId || !this.run || !bounded(data.nonce, 256)) return
            this.run.nonce = data.nonce
            this.events.trigger('state')
        }
        else if(data.type === 'circuitAck')
        {
            if(!this.pending || data.requestId !== this.pending.requestId || typeof data.ok !== 'boolean') return
            this.finishPending(data.ok ? 'saved' : 'rejected')
        }
    }

    beginRun()
    {
        this.endRun()
        if(!this.available) return null
        const run = { requestId: this.id(), car: this.car, nonce: null }
        if(!this.send({ type: 'circuitRunStart', requestId: run.requestId })) return null
        this.run = run
        return run
    }

    canSubmit(run)
    {
        return Boolean(this.available && run && run === this.run && run.nonce && !this.pending)
    }

    submit(run, tag, countryCode, timings)
    {
        if(!this.canSubmit(run) || !tagPattern.test(tag) || !flagPattern.test(countryCode) ||
            !Array.isArray(timings) || timings.length !== 9 ||
            !timings.every((value, i) => Number.isSafeInteger(value) && value >= 0 && (!i || value > timings[i - 1])))
            return Promise.resolve('rejected')

        const duration = timings.at(-1)
        if(duration < 3500 || duration > 600000) return Promise.resolve('rejected')
        const fingerprint = JSON.stringify([tag, countryCode, timings])
        if(run.submission?.fingerprint !== fingerprint) run.submission = { fingerprint, requestId: this.id() }
        const { requestId } = run.submission
        return new Promise(resolve =>
        {
            const timeout = setTimeout(() => this.finishPending('unknown'), 8000)
            this.pending = { requestId, timeout, resolve }
            if(!this.send({ type: 'circuitInsert', requestId, nonce: run.nonce, tag, countryCode, duration, checkpointTimings: timings }))
                this.finishPending('unknown')
            this.events.trigger('state')
        })
    }

    id() { return `race-${++this.nextId}` }

    finishPending(result)
    {
        if(!this.pending) return
        const { resolve, timeout } = this.pending
        this.pending = null
        clearTimeout(timeout)
        if(result === 'saved') this.run = null
        resolve(result)
        this.events.trigger('state')
    }

    endRun()
    {
        this.run = null
        this.finishPending('unknown')
    }

    dispose()
    {
        this.disposed = true
        clearTimeout(this.reconnect)
        clearTimeout(this.dayTimer)
        clearTimeout(this.boardTimeout)
        if(this.url) globalThis.document?.removeEventListener('visibilitychange', this.onVisible)
        if(this.socket) this.resetSocket(this.socket)
    }
}
