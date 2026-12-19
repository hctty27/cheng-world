import { clamp } from 'three/src/math/MathUtils.js'
import { tickOrder } from '../engine/core/GameLoop.ts'
import { MapArtwork, mapDay, mapNight } from './MapArtwork.js'

export class Map
{
    constructor(game, context)
    {
        this.game = game
        this.context = context

        const controller = new AbortController()
        this.signal = controller.signal
        context.onDispose(() => controller.abort())

        this.initiated = false
        this.modal = this.game.modals.items.get('map')
        this.element = this.modal.element.querySelector('.js-map-container')
        this.artwork = new MapArtwork(() => this.element.ownerDocument.createElement('img'))
        context.onDispose(() => this.artwork.dispose())

        this.setTrigger()
        this.setInputs()

        this.listen(this.modal.events, 'open', () =>
        {
            if(!this.initiated)
                this.init()

            this.texture.update()
            this.updatePlayerVehicle()
            this.update()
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
        this.player.roundedPosition = { x: null, y: null }
        this.player.roundedRotation = null
        this.player.vehicleId = null
    }

    updatePlayerVehicle()
    {
        const vehicle = this.game.vehicles?.current
        if(!vehicle?.id || vehicle.id === this.player.vehicleId)
            return

        this.player.vehicleId = vehicle.id
        const { element } = this.player
        element.dataset.vehicle = vehicle.id
        if(vehicle.mapIcon)
        {
            // Inline absolute URL keeps both domain-root and path previews
            // independent of the location of the bundled stylesheet.
            const icon = new URL(vehicle.mapIcon, element.ownerDocument.baseURI)
            element.style.setProperty('--vehicle-map-icon', `url("${icon.href}")`)
        }
        else element.style.removeProperty('--vehicle-map-icon')
    }
    
    get textureUrl()
    {
        return this.game.dayCycles.intervalEvents.get('night').inInterval ? mapNight : mapDay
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

    worldToMap(coordinates)
    {
        let x = coordinates.x
        let y = typeof coordinates.z !== 'undefined' ? coordinates.z : coordinates.y

        x /= this.game.terrain.size
        y /= this.game.terrain.size

        x += 0.5
        y += 0.5

        x = clamp(x, 0, 1)
        y = clamp(y, 0, 1)

        return { x, y }
    }

    update()
    {
        if(!this.modal.isOpen)
            return

        this.updatePlayerVehicle()

        if(!this.game.player || !this.game.physicalVehicle)
            return

        const playerRoundedX = Math.round(this.game.player.position.x)
        const playerRoundedY = Math.round(this.game.player.position.z)
        const playerRoundedRotation = Math.round(this.game.physicalVehicle.yRotation * 100)

        if(
            playerRoundedX !== this.player.roundedPosition.x ||
            playerRoundedY !== this.player.roundedPosition.y ||
            playerRoundedRotation !== this.player.roundedRotation
        )
        {
            this.player.roundedPosition.x = playerRoundedX
            this.player.roundedPosition.y = playerRoundedY
            this.player.roundedRotation = playerRoundedRotation

            const playerCoordinates = this.worldToMap(this.player.roundedPosition)
            const x = Math.round(playerCoordinates.x * 1000) / 10
            const y = Math.round(playerCoordinates.y * 1000) / 10

            this.player.element.style.left = `${x}%`
            this.player.element.style.top = `${y}%`
            this.player.element.style.transform = `rotate(${-this.game.physicalVehicle.yRotation}rad)`
        }
    }
}