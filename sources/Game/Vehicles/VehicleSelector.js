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
        this.revision = 0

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
        const revision = ++this.revision
        this.index = (index + vehicles.length) % vehicles.length
        const vehicle = vehicles[this.index]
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
        if(['garage.loading', 'garage.current', 'garage.switching'].includes(this.ui.garage.action))
            return
        if(this.ui.garage.action === 'garage.retry')
            return this.browse(this.index)

        const revision = this.revision
        this.update('garage.switching')
        try
        {
            const selected = await this.manager.select(vehicles[this.index])
            if(!selected) return
            if(revision === this.revision) this.update('garage.current')
            else this.ui.garage = { ...this.ui.garage, current: this.manager.current.id }
        }
        catch
        {
            if(revision === this.revision)
                this.update('garage.retry', 'garage.error')
        }
    }
}
