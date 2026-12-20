import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWorldShowcase, managedShowcase } from '../sources/data/managedShowcase.js'
import lab from '../sources/data/lab.js'

const content = {
    profile: {
        'zh-CN': { name: '程', role: '开发者', intro: '<b>这是普通文本</b>', careerTitle: '技术与兴趣' },
        en: { name: 'Cheng', role: 'Developer', intro: 'Hello' }
    },
    social: [{ name: 'Site', slot: 5, url: 'https://hcsi.cc', visible: true }],
    lab: [{ id: lab[0].titleKey, title: lab[0].title, url: lab[0].url, cover: '', description: 'A black hole.', visible: true }]
}
const fixture = () => structuredClone({ configured: true, content })

test('configured showcase preserves stock art, titles and prior lab visit identity', () => {
    const result = managedShowcase(fixture())
    assert.deepEqual(result.profileMessages['zh-CN'], {
        'home.name': '程', 'home.role': '开发者', 'home.explore': '<b>这是普通文本</b>', 'map.career': '技术与兴趣'
    })
    assert.equal(result.profileMessages.en['home.explore'], 'Hello')
    assert.equal(result.profileMessages['zh-TW']['home.name'], '')
    assert.deepEqual(result.social, [{ name: 'Site', slot: 5, url: 'https://hcsi.cc/' }])
    assert.equal(result.lab[0].image, lab[0].image)
    assert.equal(result.lab[0].imageMini, lab[0].imageMini)
    assert.equal(result.lab[0].titleKey, lab[0].titleKey)
    assert.equal(result.lab[0].legacyTitle, lab[0].title)
    assert.equal(result.lab[0].description, 'A black hole.')
})

test('published overrides support remote covers, edited titles, and hidden or empty catalogs', () => {
    const value = fixture()
    value.content.lab[0].title = '<em>Black hole revised</em>'
    value.content.lab[0].cover = 'https://hcsi.cc/cover.webp'
    value.content.lab.push({ id: 'other', title: 'Other', url: 'https://hcsi.cc/other' })
    let result = managedShowcase(value)
    assert.equal(result.lab[0].title, '<em>Black hole revised</em>')
    assert.equal(result.lab[0].titleKey, null)
    assert.equal(result.lab[0].imageMini, 'https://hcsi.cc/cover.webp')
    assert.equal(result.lab[0].achievementKey, 'managed-lab:' + lab[0].titleKey)
    assert.equal(result.lab[1].image, '')
    value.content.social[0].visible = false
    value.content.lab.forEach(row => row.visible = false)
    result = managedShowcase(value)
    assert.deepEqual(result.social, [])
    assert.deepEqual(result.lab, [])
    assert.equal(managedShowcase({ configured: false }), null)
})

test('dangerous URLs, duplicate identifiers or slots, and unknown local paths are rejected', () => {
    const value = fixture()
    value.content.social.push(
        { name: 'Duplicate', slot: 5, url: 'https://hcsi.cc/' },
        { name: 'Injected', slot: 6, url: 'javascript:alert(1)' },
        { name: 'Out of range', slot: 8, url: 'https://hcsi.cc/' },
        { name: 'Credentials', slot: 3, url: 'https://user:pass@hcsi.cc/' }
    )
    value.content.lab.push(
        { id: 'id', title: 'Untrusted cover', url: 'https://hcsi.cc', cover: '../../secrets' },
        { id: 'id', title: 'Duplicate', url: 'https://hcsi.cc' },
        { id: 'invalid/id', title: 'Invalid ID', url: 'https://hcsi.cc' },
        { id: 'bad-protocol', title: 'Injection', url: 'javascript:alert(1)' }
    )
    const result = managedShowcase(value)
    assert.equal(result.social.length, 1)
    assert.equal(result.lab.length, 2)
    assert.equal(result.lab[1].image, '')
})

test('loader is credentialless, retains last valid content during errors, clears it when unconfigured', async () => {
    const cache = new Map()
    const storage = { setItem: (k, v) => cache.set(k, v), getItem: k => cache.get(k), removeItem: k => cache.delete(k) }
    const options = { storage, fetcher: async (url, options) => {
        assert.equal(url, 'https://api.hcsi.cc/api/world-showcase')
        assert.equal(options.credentials, 'omit')
        assert.equal(options.redirect, 'error')
        assert.ok(options.signal instanceof AbortSignal)
        return { ok: true, json: async () => fixture() }
    } }
    const load = () => loadWorldShowcase('', 'wss://api.hcsi.cc/race', options)
    assert.equal((await load()).social.length, 1)
    options.fetcher = async () => { throw Error('offline') }
    assert.equal((await load()).lab.length, 1)
    options.fetcher = async () => ({ ok: true, json: async () => ({ configured: false }) })
    assert.equal(await load(), null)
    assert.equal(cache.size, 0)
})

test('runtime i18n writes managed intro literally and leaves static metadata alone', async () => {
    const { I18n, translate } = await import('../sources/Game/I18n.js')
    const i18n = Object.create(I18n.prototype)
    const value = fixture()
    value.content.profile['zh-CN'].intro = '<img src=x onerror=alert(1)>{0}'
    i18n.language = 'zh-CN'
    i18n.showcaseProfile = managedShowcase(value).profileMessages
    const intro = { childElementCount: 0, dataset: {} }
    i18n.bind(intro, 'home.explore')
    assert.equal(intro.textContent, value.content.profile['zh-CN'].intro)
    assert.equal(i18n.t('site.description'), translate('zh-CN', 'site.description'))
    i18n.language = 'en'
    assert.equal(i18n.t('home.explore'), 'Hello')
    i18n.language = 'zh-TW'
    assert.equal(i18n.t('home.explore'), translate('zh-TW', 'home.explore'))
})
