import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { I18n } from '../sources/Game/I18n.js'
import simplified from '../sources/locales/zh-CN.js'
import traditional from '../sources/locales/zh-TW.js'
import english from '../sources/locales/en.js'
import achievements from '../sources/data/achievements.js'
import lab from '../sources/data/lab.js'
import projects from '../sources/data/projects.js'

const slots = text => text.match(/\{\d+\}/g) ?? []

test('All languages have nonempty translations and matching child slots', () =>
{
    for(const messages of [ simplified, traditional, english ])
    {
        assert.deepEqual(Object.keys(messages).sort(), Object.keys(simplified).sort())
        for(const [ key, value ] of Object.entries(messages))
        {
            assert.ok(value.trim(), key)
            assert.deepEqual(slots(value), slots(simplified[key]), key)
        }
    }
})

test('UI, map, achievements and project data reference existing translations', () =>
{
    const keys = new Set()
    const dir = new URL('../sources/', import.meta.url)
    for(const path of readdirSync(dir, { recursive: true }))
    {
        if(!/\.(js|html)$/.test(path))
            continue
        const source = readFileSync(new URL(path, dir), 'utf8')
        for(const match of source.matchAll(/(?:data-i18n(?:-label|-placeholder)?="|i18n\.(?:t\(|bind\(\w+, )')([\w.]+)["']/g))
            keys.add(match[1])
        for(const match of source.matchAll(/respawnName: '(\w+)'/g))
            keys.add('map.' + match[1])
    }

    for(const [ , id ] of achievements)
    {
        keys.add(`achievement.${id}.title`)
        keys.add(`achievement.${id}.description`)
    }
    for(const item of lab)
        keys.add(item.titleKey)
    for(const project of projects)
        for(const role of [ project.attributes.role ].flat())
            keys.add(role)

    for(const key of keys)
        assert.ok(Object.hasOwn(simplified, key), key)
})

test('Default, switching, persistence, invalid preferences and storage errors', t =>
{
    const root = { documentElement: {}, querySelectorAll: () => [] }
    const values = new Map([ [ 'achievements', 'existing progress' ] ])
    const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
    for(const [ key, value ] of Object.entries({ document: root, localStorage: storage }))
    {
        const previous = Object.getOwnPropertyDescriptor(globalThis, key)
        Object.defineProperty(globalThis, key, { configurable: true, value })
        t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key])
    }

    const i18n = new I18n()
    assert.equal(i18n.language, 'zh-CN')
    const events = []
    i18n.events.on('change', code => events.push(code))
    for(const code of [ 'zh-TW', 'en', 'en', 'invalid' ])
        i18n.setLanguage(code)
    assert.deepEqual(events, [ 'zh-TW', 'en' ])
    assert.equal(root.documentElement.lang, 'en')
    assert.equal(new I18n().language, 'en')
    assert.equal(values.get('achievements'), 'existing progress')
    values.set('cheng-world.language', 'invalid')
    assert.equal(new I18n().language, 'zh-CN')
    storage.getItem = storage.setItem = () => { throw new Error('Storage blocked') }
    const ephemeral = new I18n()
    ephemeral.setLanguage('zh-TW')
    assert.equal(ephemeral.t('settings.title'), '設定')
})

test('Repeated switches preserve existing UI elements and live values', () =>
{
    const i18n = Object.create(I18n.prototype)
    const counter = { textContent: '15' }
    const element = {
        dataset: {}, children: [ counter ], childElementCount: 1,
        replaceChildren(...nodes) { this.nodes = nodes }
    }
    for(const language of [ 'en', 'zh-CN', 'zh-TW' ])
    {
        i18n.language = language
        i18n.bind(element, 'rewards.unlock')
        assert.ok(element.nodes.includes(counter))
        assert.equal(counter.textContent, '15')
    }
})
