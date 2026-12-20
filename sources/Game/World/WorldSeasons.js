import { projectAPI } from '../../data/managedProjects.js'

// World decorations follow the real calendar in Beijing, not the in-game day cycle.
const calendar = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    calendar: 'gregory',
    numberingSystem: 'latn',
    month: '2-digit',
    day: '2-digit'
})

// Inclusive recurring MM-DD windows. A window can wrap across January 1.
const christmasId = 'riversideChristmas'
const fallback = { id: christmasId, from: '12-01', through: '12-31' }
const storageKey = 'cheng-world.christmas-schedule.v1'
const maxDay = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function validDate(value)
{
    if(typeof value !== 'string' || !/^\d{2}-\d{2}$/.test(value)) return false
    const [month, day] = value.split('-').map(Number)
    return month >= 1 && month <= 12 && day >= 1 && day <= maxDay[month - 1]
}

function validSettings(value)
{
    return typeof value?.enabled === 'boolean' && validDate(value.from) && validDate(value.through)
}

export async function loadWorldSeasons(override, raceURL, { fetcher = globalThis.fetch, storage } = {})
{
    try { storage ??= globalThis.localStorage } catch {}
    const base = projectAPI(override, raceURL)
    if(!base) return [fallback]
    const endpoint = new URL('/api/world-season', base).href
    const key = storageKey + ':' + endpoint
    let settings
    try
    {
        const response = await fetcher(endpoint, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(1800) })
        if(response.ok)
        {
            const value = await response.json()
            if(validSettings(value))
            {
                settings = { enabled: value.enabled, from: value.from, through: value.through }
                try { storage?.setItem(key, JSON.stringify(settings)) } catch {}
            }
        }
    }
    catch {}
    if(!settings)
    {
        try
        {
            const cached = JSON.parse(storage?.getItem(key))
            if(validSettings(cached)) settings = cached
        }
        catch {}
    }
    if(!settings) return [fallback]
    return settings.enabled ? [{ id: christmasId, from: settings.from, through: settings.through }] : []
}

export function activeWorldSeasons(now = new Date(), schedule = [fallback])
{
    const parts = calendar.formatToParts(now)
    const today = parts.find(part => part.type === 'month').value + '-' + parts.find(part => part.type === 'day').value
    return schedule.filter(({ from, through }) => from <= through
        ? today >= from && today <= through
        : today >= from || today <= through
    ).map(({ id }) => id)
}
