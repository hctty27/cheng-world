import { vehicles } from '../../data/vehicles.js'
import { VehiclePreview } from './VehiclePreview.js'

export class VehicleSelector
{
    constructor(game)
    {
        this.game = game
        this.manager = game.vehicles
        const item = game.menu.items.get('options')
        const panel = item.contentElement
        this.stage = item.previewElement.querySelector('.garage-stage')
        this.use = panel.querySelector('.garage-use')
        this.status = panel.querySelector('.garage-status')
        this.counter = panel.querySelector('.garage-index')
        this.revision = 0

        this.buttons = vehicles.map((vehicle, index) =>
        {
            const button = document.createElement('button')
            button.className = 'garage-choice'
            const name = document.createElement('span')
            const detail = document.createElement('small')
            game.i18n.bind(name, vehicle.name)
            game.i18n.bind(detail, vehicle.detail)
            button.append(name, detail)
            button.addEventListener('click', () => this.browse(index))
            panel.querySelector('.garage-list').append(button)
            return button
        })
        panel.querySelector('.garage-prev').addEventListener('click', () => this.browse(this.index - 1))
        panel.querySelector('.garage-next').addEventListener('click', () => this.browse(this.index + 1))
        this.use.addEventListener('click', () => this.apply())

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
    }

    update(action, message)
    {
        this.buttons.forEach((button, index) =>
        {
            button.setAttribute('aria-pressed', index === this.index)
            button.classList.toggle('driving', vehicles[index] === this.manager.current)
        })
        this.use.disabled = action === 'garage.current' || action === 'garage.loading'
        this.game.i18n.bind(this.use, action)
        if(message)
            this.game.i18n.bind(this.status, message)
        else
        {
            delete this.status.dataset.i18n
            this.status.textContent = ''
        }
    }

    async browse(index)
    {
        const revision = ++this.revision
        this.index = (index + vehicles.length) % vehicles.length
        const vehicle = vehicles[this.index]
        this.counter.textContent = [ this.index + 1, vehicles.length ].map(n => String(n).padStart(2, '0')).join(' / ')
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

        const action = this.manager.current === vehicle ? 'garage.current' : 'garage.use'
        try
        {
            this.preview ??= new VehiclePreview(this.stage.querySelector('canvas'))
            this.ready ??= this.preview.init()
            await this.ready
            if(revision !== this.revision)
                return
            this.preview.show(template, vehicle.fit)
            this.update(action)
        }
        catch(error)
        {
            console.warn('Vehicle preview unavailable', error)
            if(revision === this.revision)
                this.update(action, 'garage.previewError')
        }
    }

    async apply()
    {
        if(this.use.dataset.i18n === 'garage.retry')
            return this.browse(this.index)

        const revision = this.revision
        this.update('garage.loading')
        try
        {
            const selected = await this.manager.select(vehicles[this.index])
            if(revision === this.revision && selected)
                this.update('garage.current')
        }
        catch
        {
            if(revision === this.revision)
                this.update('garage.retry', 'garage.error')
        }
    }
}
