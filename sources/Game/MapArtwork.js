// Keep the day and night artwork alive across cockpit and vehicle changes.
export const mapDay = 'ui/map/map-day.webp'
export const mapNight = 'ui/map/map-night.webp'

export class MapArtwork
{
    constructor(makeImage = () => new Image(), now = () => performance.now())
    {
        this.makeImage = makeImage
        this.now = now
        this.entries = new Map([mapDay, mapNight].map(url => [url, { ready: null, pending: null, retryAt: 0, failures: 0 }]))
        for(const url of this.entries.keys()) this.load(url)
    }

    load(url)
    {
        const entry = this.entries.get(url)
        if(!entry || entry.ready || entry.pending || this.now() < entry.retryAt) return

        const image = this.makeImage()
        entry.pending = image
        const finish = ok =>
        {
            image.onload = image.onerror = null
            entry.pending = null
            if(ok && image.naturalWidth > 0)
            {
                entry.ready = image
                return
            }

            // Back off rather than requesting a broken image at cockpit redraw rate.
            entry.failures++
            entry.retryAt = this.now() + 1000 * 2 ** Math.min(4, entry.failures - 1)
        }
        image.onload = () => finish(true)
        image.onerror = () => finish(false)
        image.src = url
    }

    get(url)
    {
        const alternate = url === mapNight ? mapDay : mapNight
        this.load(url)
        this.load(alternate)
        return this.entries.get(url)?.ready ?? this.entries.get(alternate)?.ready ?? null
    }

    dispose()
    {
        for(const { pending } of this.entries.values())
            if(pending) pending.onload = pending.onerror = null
        this.entries.clear()
    }
}
