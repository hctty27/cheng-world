import { projectAPI } from '../data/managedProjects.js'

const key = 'cheng-world.visit-token'
const raceKey = 'cheng-world.race-token'
const heartbeat = 30_000
const idle = 60_000

export function visitorTrackingAllowed(navigator)
{
    return navigator?.globalPrivacyControl !== true && navigator?.doNotTrack !== '1'
}

export class VisitorLog
{
    constructor(game, endpoint, { doc = document, storage, fetcher = (...args) => globalThis.fetch(...args), clock = Date.now } = {})
    {
        this.game = game
        this.endpoint = endpoint
        this.doc = doc
        this.fetcher = fetcher
        this.clock = clock
        this.lastInput = -Infinity
        this.resume = true
        this.queue = Promise.resolve()
        try { this.storage = storage ?? globalThis.localStorage } catch { /* optional */ }
        this.onInput = () => { if(!doc.hidden) this.lastInput = this.clock() }
        this.onVisibility = () => {
            this.resume = true
            this.lastInput = -Infinity
            if(!doc.hidden && !this.opened) this.open()
        }
        doc.addEventListener('keydown', this.onInput, { passive: true })
        doc.addEventListener('pointerdown', this.onInput, { passive: true })
        doc.addEventListener('visibilitychange', this.onVisibility)
        if(!doc.hidden) this.open()
        this.timer = setInterval(() => this.pulse(), heartbeat)
    }

    static mount(game, override, raceURL)
    {
        if(!visitorTrackingAllowed(globalThis.navigator)) return null
        const base = projectAPI(override, raceURL)
        return base ? new VisitorLog(game, new URL('/api/visits', base).href) : null
    }

    open()
    {
        this.opened = true
        return this.send('open').then(ok => { if(!ok) this.opened = false })
    }

    startDriving()
    {
        this.driving = true
        this.lastInput = this.clock()
        if(this.doc.hidden) return
        this.resume = false
        return this.send('drive').then(ok => { if(!ok) this.resume = true })
    }

    pulse()
    {
        if(this.doc.hidden)
        {
            this.resume = true
            return
        }
        if(!this.opened && !this.driving) return this.open()
        if(!this.driving) return
        const p = this.game.player
        if(p && (Math.abs(p.accelerating) > .05 || Math.abs(p.steering) > .05 || p.braking > .05))
            this.lastInput = this.clock()
        if(this.clock() - this.lastInput >= idle)
        {
            this.resume = true
            return
        }
        const phase = this.resume ? 'drive' : 'active'
        this.resume = false
        return this.send(phase).then(ok => { if(!ok) this.resume = true })
    }

    send(phase)
    {
        const request = async () => {
            if(this.disposed || this.doc.hidden) return false
            let token = this.token ?? ''
            try { token = this.storage?.getItem(key) || token || this.storage?.getItem(raceKey) || '' }
            catch { /* Storage may be unavailable in a private window. */ }
            try
            {
                const response = await this.fetcher(this.endpoint, {
                    method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
                    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
                    body: JSON.stringify({ phase, token }), signal: AbortSignal.timeout(4500)
                })
                if(!response.ok) return false
                if(response.status === 204) { this.dispose(); return true }
                const data = await response.json()
                if(typeof data.token !== 'string' || !/^v1\.[\w-]{22}\.[\w-]{43}$/.test(data.token)) return false
                this.token = data.token
                try { this.storage?.setItem(key, data.token) } catch { /* optional */ }
                return true
            }
            catch { return false }
        }
        // Serialize token minting across tabs when Web Locks is available.
        // Once issued, the DB independently deduplicates concurrent tabs.
        this.queue = this.queue.then(() => {
            const locks = globalThis.navigator?.locks
            return !this.token && locks ? locks.request(key, request).catch(() => false) : request()
        })
        return this.queue
    }

    dispose()
    {
        this.disposed = true
        clearInterval(this.timer)
        this.doc.removeEventListener('keydown', this.onInput)
        this.doc.removeEventListener('pointerdown', this.onInput)
        this.doc.removeEventListener('visibilitychange', this.onVisibility)
    }
}
