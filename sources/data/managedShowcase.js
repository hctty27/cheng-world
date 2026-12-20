import lab from './lab.js'
import { projectAPI } from './managedProjects.js'

const stockLab = new Map(lab.map(item => [item.titleKey, item]))
const locales = ['zh-CN', 'zh-TW', 'en']

function safeHTTPS(s)
{
    if(typeof s !== 'string' || !s.startsWith('https://') || s.length > 1024 || /[\\<>\s]/.test(s)) return ''
    try
    {
        const url = new URL(s)
        return url.hostname && !url.username && !url.password ? url.href : ''
    }
    catch { return '' }
}

function copy(s, max)
{
    if(typeof s !== 'string') return ''
    return Array.from(s.trim()).slice(0, max).join('')
}

export function managedShowcase(payload)
{
    const { profile, social, lab } = payload?.content || {}
    if(payload?.configured !== true || !profile || typeof profile !== 'object' ||
        !Array.isArray(social) || !Array.isArray(lab)) return null

    const profileMessages = Object.fromEntries(locales.map(language =>
    {
        const row = profile[language]
        return [language, {
            'home.name': copy(row?.name, 32),
            'home.role': copy(row?.role, 64),
            'home.explore': copy(row?.intro, 260),
            'map.career': copy(row?.careerTitle, 36)
        }]
    }))

    const slots = new Set()
    const socialLinks = []
    for(const row of social.slice(0, 8))
    {
        const slot = row?.slot
        const name = copy(row?.name, 32)
        const url = safeHTTPS(row?.url)
        if(row?.visible === false || !name || !url || !Number.isInteger(slot) ||
            slot < 0 || slot > 7 || slots.has(slot)) continue

        slots.add(slot)
        socialLinks.push({ slot, name, url })
    }

    const ids = new Set()
    const exhibits = []
    for(const row of lab.slice(0, 24))
    {
        const id = row?.id
        const title = copy(row?.title, 64)
        const url = safeHTTPS(row?.url)
        if(row?.visible === false || !title || !url || typeof id !== 'string' ||
            !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(id) || ids.has(id)) continue
        ids.add(id)
        const stock = stockLab.get(id)
        const cover = safeHTTPS(row.cover)
        const image = cover || stock?.image || ''
        const imageMini = cover || stock?.imageMini || ''
        exhibits.push({
            title, url, image, imageMini,
            titleKey: stock?.title === title ? stock.titleKey : null,
            description: copy(row.description, 120),
            achievementKey: 'managed-lab:' + id,
            legacyTitle: stock?.title
        })
    }
    return { profileMessages, social: socialLinks, lab: exhibits }
}

export async function loadWorldShowcase(override, raceURL, { fetcher = globalThis.fetch, storage } = {})
{
    try { storage ??= globalThis.localStorage } catch {}
    const base = projectAPI(override, raceURL)
    if(!base) return null
    const endpoint = new URL('/api/world-showcase', base).href
    const key = 'cheng-world.showcase.v1:' + endpoint
    try
    {
        const response = await fetcher(endpoint, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(1800) })
        if(response.ok)
        {
            const value = await response.json()
            const showcase = managedShowcase(value)
            if(showcase)
            {
                try { storage?.setItem(key, JSON.stringify(value)) } catch {}
                return showcase
            }
            if(value?.configured === false)
            {
                try { storage?.removeItem(key) } catch {}
                return null
            }
        }
    }
    catch {}
    try { return managedShowcase(JSON.parse(storage?.getItem(key))) }
    catch { return null }
}
