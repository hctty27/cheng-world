import { vehicles } from '../../data/vehicles.js'
import { VehiclePreview } from './VehiclePreview.js'

export class VehicleSelector
{
    constructor(game, ui, onDispose)
    {
        this.game = game
        this.ui = ui
        this.manager = game.vehicles
        const item = game.menu.items.get('options')
        this.stage = item.previewElement.querySelector('.garage-stage')
        // Mobile uses the existing iOS/iPadOS/Android classification, plus
        // touch-first devices not identified by their UA. Graphics quality
        // controls the main scene and is not a safe proxy for memory limits.
        this.staticPreview = game.quality?.mobile ||
            globalThis.matchMedia?.('(pointer: coarse) and (hover: none)').matches === true
        if(this.staticPreview)
        {
            this.stage.classList.add('uses-static-preview')
            this.poster = this.stage.querySelector('.garage-poster')
        }
        this.revision = 0
        this.applying = false

        const sync = () =>
        {
            const visible = item.isOpen && item.tabs.items.current.name === 'garage'
            this.stage.hidden = !visible
            if(visible)
                this.browse(Math.max(0, vehicles.indexOf(this.manager.current)))
            else
            {
                this.revision++
                this.preview?.stop()
            }
        }
        item.tabs.element.addEventListener('tabchange', sync)
        game.menu.events.on('open', sync)
        item.events.on('close', sync)
        onDispose(() =>
        {
            this.revision++
            item.tabs.element.removeEventListener('tabchange', sync)
            game.menu.events.off('open', sync)
            item.events.off('close', sync)
            this.preview?.stop()
            this.preview?.renderer?.dispose()
        })
    }

    update(action, message = '')
    {
        this.ui.garage = { index: this.index, current: this.manager.current.id, action, message }
    }

    async browse(index)
    {
        if(this.applying) return
        const revision = ++this.revision
        this.index = (index + vehicles.length) % vehicles.length
        const vehicle = vehicles[this.index]
        if(this.staticPreview)
        {
            const src = `./${vehicle.garagePoster}`
            if(this.poster.getAttribute('src') !== src) this.poster.setAttribute('src', src)
            this.poster.alt = this.game.i18n.t(vehicle.name)
            this.poster.hidden = false
            this.update(this.manager.current === vehicle ? 'garage.current' : 'garage.use')
            return
        }
        this.preview?.stop()
        this.update('garage.loading')
        let template
        try { template = await this.manager.load(vehicle) }
        catch
        {
            if(revision === this.revision)
                this.update('garage.retry', 'garage.error')
            return
        }
        if(revision !== this.revision)
            return

        this.update(this.manager.current === vehicle ? 'garage.current' : 'garage.use')
        try
        {
            this.preview ??= new VehiclePreview(this.stage.querySelector('canvas'))
            this.ready ??= this.preview.init()
            await this.ready
            if(revision !== this.revision)
                return
            this.preview.show(template, vehicle.fit)
        }
        catch(error)
        {
            console.warn('Vehicle preview unavailable', error)
            if(revision === this.revision)
                this.update(this.ui.garage.action, 'garage.previewError')
        }
    }

    async apply()
    {
        if(this.applying || ['garage.loading', 'garage.current', 'garage.switching'].includes(this.ui.garage.action))
            return
        if(!this.staticPreview && this.ui.garage.action === 'garage.retry')
            return this.browse(this.index)

        const vehicle = vehicles[this.index]
        this.applying = true
        this.update('garage.switching')
        try
        {
            await this.manager.select(vehicle)
            this.update(this.manager.current === vehicle ? 'garage.current' : 'garage.use')
        }
        catch
        {
            this.update('garage.retry', 'garage.error')
        }
        finally
        {
            this.applying = false
        }
    }
}
