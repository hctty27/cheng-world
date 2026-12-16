import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPinia, disposePinia } from 'pinia'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { usePanel, useTelemetry } from '../sources/ui/store.ts'
import { VehicleSelector } from '../sources/Game/Vehicles/VehicleSelector.js'
import { Events } from '../sources/Game/Events.js'
import { vehicles } from '../sources/data/vehicles.js'

test('Vue menu, settings, garage and HUD render in each supported language', async t => {
    const vite = await createServer({
        configFile: false, plugins: [vue()], appType: 'custom',
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true }
    })
    t.after(() => vite.close())
    const panel = (await vite.ssrLoadModule('/sources/ui/Panel.vue')).default
    const hud = (await vite.ssrLoadModule('/sources/ui/TrackHud.vue')).default
    for (const [language, title, bridge] of [['zh-CN','驾驶视角','跨线桥'], ['zh-TW','駕駛視角','跨線橋'], ['en','Driving view','Bridge']]) {
        const pinia = createPinia()
        t.after(() => disposePinia(pinia))
        const ui = usePanel(pinia)
        assert.equal(ui.language, 'zh-CN')
        ui.$patch({ language, page: 'options', renderer: 'WebGPU', quality: 1, ready: true })
        const ctx = {}
        await renderToString(createSSRApp(panel, { commands: {} }).use(pinia),ctx)
        const nav = ctx.teleports['.js-menu .js-navigation']
        assert.equal(nav.match(/js-navigation-item/g).length,7)
        assert.equal(nav.match(/aria-current="page"/g).length,1)
        assert.ok(ctx.teleports['#settings-rows'].includes(title))
        assert.ok(ctx.teleports['#settings-rows'].includes('WebGPU'))
        assert.equal(ctx.teleports['.js-menu .garage-inner'].match(/garage-choice/g).length,vehicles.length)
        useTelemetry(pinia).$patch({speed: 63, height: 8.17})
        const track = await renderToString(createSSRApp(hud, {language,points:['bridge']}).use(pinia))
        assert.ok(track.includes(bridge))
        assert.match(track, />63<\/span>/)
        assert.match(track, /8\.2 m/)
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
    const manager = {
        current: vehicles[0], load: vehicle => vehicle === vehicles[0] ? first.promise : Promise.reject(Error('offline'))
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
    await garage.apply()
    assert.equal(ui.garage.action, 'garage.use')
    assert.equal(ui.garage.message, '')
    dispose()
    const revision = garage.revision
    menu.events.trigger('open')
    item.tabs.element.dispatchEvent(new Event('tabchange'))
    assert.equal(garage.revision, revision)
})
