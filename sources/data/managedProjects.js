import { managedProjectAchievementKey } from './projectAchievement.js'

const blank = Object.freeze({
    title: 'Cheng World', titleSmall: ['Cheng World'], url: '',
    attributes: {}, distinctions: [], images: ['']
})

export function projectAPI(override, raceURL)
{
    try
    {
        const url = new URL(override || raceURL)
        if(!override)
        {
            if(url.protocol !== 'wss:' && url.protocol !== 'ws:') return null
            if(url.port === '443' || url.protocol === 'wss:') url.protocol = 'https:'
            else url.protocol = 'http:'
            url.pathname = '/api/projects'
            url.search = ''
            url.hash = ''
        }
        return (!url.username && !url.password && (url.protocol === 'https:' ||
            (url.protocol === 'http:' && ['127.0.0.1','localhost'].includes(url.hostname)))) ? url.href : null
    }
    catch { return null }
}

function safeHTTPS(value)
{
    try
    {
        const url = new URL(value)
        return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
    }
    catch { return '' }
}

export function managedProjects(payload)
{
    if(payload?.configured !== true || !Array.isArray(payload.projects)) return null
    const entries = []
    for(const p of payload.projects.slice(0, 40))
    {
        const url = safeHTTPS(p?.url)
        if(p?.visible === false || !url || typeof p?.title !== 'string' || !p.title.trim()) continue
        const title = p.title.slice(0,48)
        const description = typeof p.description === 'string' ? p.description.slice(0,160) : ''
        // Canvas panel is narrow, so break longer lines without constraining the editor to a locale.
        const lines = Array.from(description.matchAll(/.{1,16}/gu), match => match[0])
        entries.push({
            title, titleSmall: [title.slice(0,20), title.slice(20,40)].filter(Boolean), url,
            attributes: description ? { at: lines.slice(0,4), ...(lines.length > 4 ? { with: lines.slice(4) } : {}) } : {},
            distinctions: [], images: [safeHTTPS(p.cover)]
        })
    }
    const urls = new Map()
    for(const entry of entries) urls.set(entry.url, (urls.get(entry.url) ?? 0) + 1)
    for(const entry of entries)
        entry.achievementKey = managedProjectAchievementKey(entry.url, urls.get(entry.url) > 1 ? entry.title : undefined)

    return entries.length ? entries : [blank]
}
