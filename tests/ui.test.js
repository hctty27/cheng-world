import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPinia, disposePinia } from 'pinia'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { usePanel } from '../sources/ui/store.ts'
import { VehicleSelector } from '../sources/Game/Vehicles/VehicleSelector.js'
import { Events } from '../sources/Game/Events.js'
import { vehicles } from '../sources/data/vehicles.js'

test('Vue menu, settings and garage render in each supported language', async t => {
    const vite = await createServer({
        configFile: false, plugins: [vue()], appType: 'custom',
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true }
    })
    t.after(() => vite.close())
    const panel = (await vite.ssrLoadModule('/sources/ui/Panel.vue')).default
    for (const [language, title] of [['zh-CN','驾驶视角'], ['zh-TW','駕駛視角'], ['en','Driving view']]) {
        const pinia = createPinia()
        t.after(() => disposePinia(pinia))
        const ui = usePanel(pinia)
        assert.equal(ui.language, 'zh-CN')
        ui.$patch({ language, page: 'options', renderer: 'WebGPU', quality: 1, ready: true, headlightsAvailable: true, headlightsMode: 2 })
        const ctx = {}
        await renderToString(createSSRApp(panel, { commands: {} }).use(pinia),ctx)
        const nav = ctx.teleports['.js-menu .js-navigation']
        assert.equal(nav.match(/js-navigation-item/g).length,7)
        assert.equal(nav.match(/aria-current="page"/g).length,1)
        assert.ok(ctx.teleports['#settings-rows'].includes(title))
        assert.ok(ctx.teleports['#settings-rows'].includes('WebGPU'))
        assert.ok(ctx.teleports['#settings-rows'].includes('id="headlights-mode"'))
        assert.match(ctx.teleports['#settings-rows'], /<select id="headlights-mode"[^>]*value="2">/)
        assert.equal(ctx.teleports['.js-menu .garage-inner'].match(/garage-choice/g).length,vehicles.length)
    }
})

test('garage ignores late responses, supports retry and disconnects on disposal', async () => {
    const item = {
        isOpen: true, events: new Events(),
        previewElement: { querySelector: () => ({}) },
        tabs: { element: new EventTarget(), items: { current: { name: 'garage' } } }
    }
    const menu = { items: new Map([['options',item]]), events: new Events() }
    const first = Promise.withResolvers()
    let attempts = 0
    const manager = {
        current: vehicles[0], load: () => ++attempts === 1 ? first.promise : Promise.reject(Error('offline'))
    }
    let dispose
    const ui = {}
    const garage = new VehicleSelector({menu,vehicles:manager},ui,fn => dispose = fn)
    const pending = garage.browse(0)
    await garage.browse(-1)
    first.resolve({})
    await pending
    assert.equal(ui.garage.action,'garage.retry')
    assert.equal(ui.garage.index,vehicles.length - 1)
    garage.preview = {async init() {},stop() {},show() {}}
    manager.load = async () => ({})
    manager.select = async vehicle => { manager.current = vehicle; return true }
    await garage.apply()
    assert.equal(ui.garage.action, 'garage.use')
    await garage.apply()
    assert.equal(ui.garage.action, 'garage.current')
    assert.equal(manager.current, vehicles.at(-1))
    assert.equal(ui.garage.message, '')
    dispose()
    const revision = garage.revision
    menu.events.trigger('open')
    item.tabs.element.dispatchEvent(new Event('tabchange'))
    assert.equal(garage.revision, revision)
})

test('you can switch to a loaded vehicle while its optional garage render is still starting', async () =>
{
    const item = {
        isOpen: true, events: new Events(),
        previewElement: { querySelector: () => ({}) },
        tabs: { element: new EventTarget(), items: { current: { name: 'garage' } } }
    }
    const menu = { items: new Map([['options', item]]), events: new Events() }
    const previewReady = Promise.withResolvers()
    const model = Promise.withResolvers()
    const applied = Promise.withResolvers()
    const manager = {
        current: vehicles[0],
        load: () => model.promise,
        select: async vehicle => { await applied.promise; manager.current = vehicle; return true }
    }
    const ui = {}
    const garage = new VehicleSelector({ menu, vehicles: manager }, ui, () => {})
    garage.preview = { init: () => previewReady.promise, stop() {}, show() {} }

    const browsing = garage.browse(1)
    assert.equal(ui.garage.action, 'garage.loading')
    await garage.apply() // Still loading the model; the active car is retained.
    assert.equal(manager.current, vehicles[0])
    model.resolve({})
    await Promise.resolve()
    assert.equal(ui.garage.action, 'garage.use')
    const switching = garage.apply()
    assert.equal(ui.garage.action, 'garage.switching')
    previewReady.resolve()
    await browsing
    assert.equal(ui.garage.action, 'garage.switching')
    applied.resolve()
    await switching
    assert.equal(ui.garage.action, 'garage.current')
    assert.equal(ui.garage.current, vehicles[1].id)
})

test('mobile garage opens and browses only posters, deferring full model work to Apply', async () =>
{
    const attrs = new Map()
    const classes = new Set()
    const poster = {
        hidden: true,
        getAttribute: name => attrs.get(name),
        setAttribute: (name, value) => attrs.set(name, value)
    }
    const stage = { hidden: true, classList: { add: n => classes.add(n) }, querySelector: n =>
    {
        assert.equal(n, '.garage-poster', 'mobile must not even look up the WebGL canvas')
        return poster
    } }
    const item = {
        isOpen: true, events: new Events(),
        previewElement: { querySelector: () => stage },
        tabs: { element: new EventTarget(), items: { current: { name: 'garage' } } }
    }
    const menu = { items: new Map([['options', item]]), events: new Events() }
    const first = Promise.withResolvers()
    const calls = []
    const manager = {
        current: vehicles[0],
        load: () => assert.fail('mobile browsing must not call the GLB loader'),
        async select(vehicle)
        {
            calls.push(vehicle)
            if(calls.length === 1) await first.promise
            this.current = vehicle
            return true
        }
    }
    const ui = {}
    const garage = new VehicleSelector({ menu, vehicles: manager, quality: { mobile: true, level: 0 },
        i18n: { t: key => key } }, ui, () => {})

    menu.events.trigger('open')
    assert.equal(stage.hidden, false)
    assert.equal(classes.has('uses-static-preview'), true)
    assert.equal(poster.hidden, false)
    assert.equal(attrs.get('src'), './vehicle/posters/su7-pro.webp')
    assert.equal(ui.garage.action, 'garage.current')

    await garage.browse(1)
    assert.equal(attrs.get('src'), './vehicle/posters/su7-ultra.webp')
    assert.equal(ui.garage.action, 'garage.use')
    assert.equal(manager.current, vehicles[0])
    assert.equal(calls.length, 0)
    assert.equal(garage.preview, undefined)

    const applying = garage.apply()
    assert.equal(ui.garage.action, 'garage.switching')
    await garage.browse(0)
    await garage.apply()
    assert.deepEqual(calls, [vehicles[1]])
    assert.equal(ui.garage.index, 1)
    assert.equal(manager.current, vehicles[0])

    first.reject(new Error('unavailable'))
    await applying
    assert.equal(manager.current, vehicles[0])
    assert.equal(ui.garage.current, vehicles[0].id)
    assert.equal(ui.garage.action, 'garage.retry')

    await garage.apply()
    assert.deepEqual(calls, [vehicles[1], vehicles[1]])
    assert.equal(ui.garage.current, vehicles[1].id)
    assert.equal(ui.garage.action, 'garage.current')
    assert.equal(garage.preview, undefined)
})
