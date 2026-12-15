import { VehicleSelector } from './Vehicles/VehicleSelector.js'
import { Game } from './Game.js'

export class Options
{
    constructor()
    {
        this.game = Game.getInstance()
        this.element = this.game.menu.items.get('options').contentElement

        const language = this.element.querySelector('.js-language')
        language.value = this.game.i18n.language
        language.addEventListener('change', () => this.game.i18n.setLanguage(language.value))
        this.game.i18n.events.on('change', value => language.value = value)

        this.setSound()
        this.setQuality()
        this.setRespawn()
        this.setReset()
        this.setRenderer()
        this.setServer()
        this.garage = new VehicleSelector(this.game)
    }

    setSound()
    {
        const element = this.element.querySelector('.js-audio-toggle')

        element.addEventListener('click', this.game.audio.mute.toggle)
    }

    setQuality()
    {
        const element = this.element.querySelector('.js-quality-toggle')
        const text = element.querySelector('span')
        const update = () => this.game.i18n.bind(text, this.game.quality.level === 0 ? 'settings.high' : 'settings.low')
        update()
        this.game.quality.events.on('change', update)

        element.addEventListener('click', () =>
        {
            this.game.quality.changeLevel(this.game.quality.level === 0 ? 1 : 0)
        })
    }

    setRespawn()
    {
        const element = this.element.querySelector('.js-respawn')

        element.addEventListener('click', () =>
        {
            this.game.player.respawn()
            this.game.menu.close()
        })
    }

    setReset()
    {
        const element = this.element.querySelector('.js-reset')

        element.addEventListener('click', () =>
        {
            this.game.reset()
            this.game.menu.close()
        })
    }

    setRenderer()
    {        
        if(this.game.rendering.renderer.backend.isWebGLBackend)
        {
            const element = this.element.querySelector('.js-renderer')
            element.classList.remove('is-success')
            element.classList.add('is-danger')

            const text = element.querySelector('span')
            text.textContent = 'WebGL'

            const tooltip = element.querySelector('.js-tooltip')
            this.game.i18n.bind(tooltip, 'settings.compatibility')
        }
    }

    setServer()
    {
        const element = this.element.querySelector('.js-server')
        const text = element.querySelector('span')
        const tooltip = element.querySelector('.js-tooltip')
        
        const update = (connected) =>
        {
            if(connected)
            {
                element.classList.add('is-success')
                element.classList.remove('is-danger')
                
                this.game.i18n.bind(text, 'settings.online')

                this.game.i18n.bind(tooltip, 'settings.multiplayer')
            }
            else
            {
                element.classList.remove('is-success')
                element.classList.add('is-danger')
                this.game.i18n.bind(text, 'settings.offline')

                this.game.i18n.bind(tooltip, 'settings.wait')
            }
        }

        update(this.game.server.connected)

        this.game.server.events.on('connected', () =>
        {
            update(true)
        })
        this.game.server.events.on('disconnected', () =>
        {
            update(false)
        })
    }
}