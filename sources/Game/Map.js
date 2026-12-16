import { createMapProjection } from '../world/map/MapProjection.ts'
import { tickOrder } from '../engine/core/GameLoop.ts'

export class Map
{
    constructor(game, context)
    {
        this.game = game
        this.context = context

        const controller = new AbortController()
        this.signal = controller.signal
        context.onDispose(() => controller.abort())

        const size = this.game.terrain.size
        this.worldToMap = createMapProjection({ centerX: 0, centerZ: 0, width: size, depth: size })
        this.initiated = false
        this.modal = this.game.modals.items.get('map')
        this.element = this.modal.element.querySelector('.js-map-container')

        this.setTrigger()
        this.setInputs()

        this.listen(this.modal.events, 'open', () =>
        {
            if(!this.initiated)
                this.init()

            this.texture.update()
        })
    }

    listen(events, name, callback)
    {
        events.on(name, callback)
        this.context.onDispose(() => events.off(name, callback))
    }

    init()
    {
        this.initiated = true
        
        this.setLocations()
        this.setPlayer()
        this.setTexture()

        this.context.onDispose(this.context.loop.onTick(tickOrder.map, () => this.update()))
    }

    setLocations()
    {
        this.locations = {}
        this.locations.items = [
            { respawnName: 'achievements', offset: { x: 0, y: -0.01 } },
            { respawnName: 'altar', offset: { x: 0, y: -0.05 } },
            { respawnName: 'behindTheScene', offset: { x: 0.01, y: 0 } },
            { respawnName: 'bowling', offset: { x: -0.08, y: 0.03 } },
            { respawnName: 'career', offset: { x: 0, y: -0.06 } },
            { respawnName: 'circuit', offset: { x: -0.08, y: -0.05 } },
            { respawnName: 'cookie', offset: { x: -0.02, y: -0.01 } },
            { respawnName: 'lab', offset: { x: -0.03, y: 0 } },
            { respawnName: 'landing', offset: { x: 0.02, y: 0 } },
            { respawnName: 'projects', offset: { x: 0, y: -0.02 } },
            { respawnName: 'social', offset: { x: -0.01, y: -0.04 } },
            { respawnName: 'timeMachine', offset: { x: 0, y: 0 } },
        ]

        for(const item of this.locations.items)
        {
            const respawn = this.game.respawns.getByName(item.respawnName)
            const mapPosition = this.worldToMap(respawn.position)

            // HTML
            const html = /* html */`
                <div class="pin"></div>
                <div class="name-container">
                    <div class="name" data-i18n="map.${item.respawnName}"></div>
                </div>
            `

            const element = document.createElement('div')
            element.classList.add('location')
            element.innerHTML = html
            this.game.i18n.render(element)
            element.style.left = `${(mapPosition.x + item.offset.x)* 100}%`
            element.style.top = `${(mapPosition.y + item.offset.y)* 100}%`
            element.style.zIndex = Math.round(mapPosition.y * 1000)
            
            this.element.append(element)

            element.addEventListener('click', () =>
            {
                this.context.events.emit('teleport', item.respawnName)
            }, { signal: this.signal })
            this.context.onDispose(() => element.remove())
        }
    }
    
    setPlayer()
    {
        this.player = {}
        this.player.element = this.element.querySelector('.js-player')
        this.player.roundedPosition = { x: 0, y: 0 }
    }
    
    get textureUrl()
    {
        return this.game.dayCycles.intervalEvents.get('night').inInterval ? 'ui/map/map-night.webp' : 'ui/map/map-day.webp'
    }

    setTexture()
    {
        this.texture = {}
        this.texture.element = this.element.querySelector('.js-texture')
        this.texture.previousUrl = null

        this.texture.element.addEventListener('load', () =>
        {
            this.texture.element.classList.add('is-visible')
        }, { signal: this.signal })
        
        this.texture.update = () =>
        {
            const url = this.textureUrl

            if(url !== this.texture.previousUrl)
            {
                this.texture.element.classList.remove('is-visible')
                this.texture.previousUrl = url
                this.texture.element.src = url
            }
        }
    }

    setTrigger()
    {
        const element = this.game.domElement.querySelector('.js-map-trigger')
        
        element.addEventListener('click', (event) =>
        {
            this.game.modals.open('map')
        }, { signal: this.signal })
        element.addEventListener('keydown', (event) =>
        {
            event.preventDefault()
        }, { signal: this.signal })
    }

    setInputs()
    {
        // Inputs keyboard
        this.game.inputs.addActions([
            { name: 'map', categories: [ 'modal', 'menu', 'wandering' ], keys: [ 'Keyboard.m', 'Keyboard.KeyM' ] },
        ])
        const actions = this.game.inputs.actions
        const action = actions.get('map')
        this.context.onDispose(() =>
        {
            if(actions.get('map') === action) actions.delete('map')
        })
        this.listen(this.game.inputs.events, 'map', (action) =>
        {
            if(action.active)
            {
                if(!this.modal.isOpen)
                    this.game.modals.open('map')
                else
                    this.game.modals.close()
            }
        })
    }

    update()
    {
        if(!this.modal.isOpen)
            return

        const playerRoundedX = Math.round(this.game.player.position.x)
        const playerRoundedY = Math.round(this.game.player.position.z)

        if(playerRoundedX !== this.player.roundedPosition.x || playerRoundedY !== this.player.roundedPosition.y)
        {
            this.player.roundedPosition.x = playerRoundedX
            this.player.roundedPosition.y = playerRoundedY

            const playerCoordinates = this.worldToMap(this.player.roundedPosition)
            const x = Math.round(playerCoordinates.x * 1000) / 10
            const y = Math.round(playerCoordinates.y * 1000) / 10

            this.player.element.style.left = `${x}%`
            this.player.element.style.top = `${y}%`
            this.player.element.style.transform = `rotate(${-this.game.physicalVehicle.yRotation}rad)`
        }
    }
}