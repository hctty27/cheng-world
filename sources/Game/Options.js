import { createApp } from 'vue'
import { createPinia, disposePinia } from 'pinia'
import { VehicleSelector } from './Vehicles/VehicleSelector.js'
import Panel from '../ui/Panel.vue'
import { usePanel } from '../ui/store.ts'

// The game owns commands and persistent preferences. Vue receives only scalar snapshots.
export class Options
{
    constructor(game, { onDispose })
    {
        const pinia = createPinia()
        onDispose(() => disposePinia(pinia))
        this.ui = usePanel(pinia)
        const ui = this.ui
        ui.$patch({
            language: game.i18n.language, muted: game.audio.mute.active,
            quality: game.quality.level, online: !!game.server.connected
        })
        const commands = {
            open: name => game.menu.open(name),
            language: value => game.i18n.setLanguage(value),
            view: mode => game.view.driving.set(mode),
            headlights: mode => game.visualVehicle?.headlights.set(Number(mode)),
            mute: () => game.audio.mute.toggle(),
            quality: () => game.quality.changeLevel(game.quality.level === 0 ? 1 : 0),
            respawn: () => { game.player.respawn(); game.menu.close() },
            reset: () => { game.reset(); game.menu.close() },
            browse: index => this.garage?.browse(index),
            apply: () => this.garage?.apply()
        }
        const app = createApp(Panel, { commands })
        app.use(pinia)
        app.mount('#game-panel')
        onDispose(() => app.unmount())

        this.listen = (events, name, callback) =>
        {
            events.on(name, callback)
            onDispose(() => events.off(name, callback))
        }
        this.listen(game.i18n.events, 'change', language => ui.language = language)
        this.listen(game.audio.events, 'muteChange', muted => ui.muted = muted)
        this.listen(game.quality.events, 'change', level => ui.quality = level)
        this.listen(game.server.events, 'connected', () => ui.online = true)
        this.listen(game.server.events, 'disconnected', () => ui.online = false)
        this.connect = () =>
        {
            ui.renderer = game.rendering.renderer.backend.isWebGLBackend ? 'WebGL' : 'WebGPU'
            ui.view = game.view.driving.mode
            ui.garage.current = game.vehicles.current.id
            this.listen(game.view.driving.events, 'change', mode => ui.view = mode)
            this.listen(game.menu.events, 'open', () => ui.page = game.menu.current.name)
            this.garage = new VehicleSelector(game, ui, onDispose)
        }
    }
}
