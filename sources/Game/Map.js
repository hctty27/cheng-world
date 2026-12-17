import { createMapProjection } from '../world/map/MapProjection.ts'
import { tickOrder } from '../engine/core/GameLoop.ts'

export class Map
{
    constructor(game, context, manifest)
    {
        this.game = game
        this.context = context

        const controller = new AbortController()
        this.signal = controller.signal
        context.onDispose(() => controller.abort())

        this.manifest = manifest
        this.worldToMap = createMapProjection(manifest.bounds)
        this.initiated = false
        this.modal = this.game.modals.items.get('map')
        this.element = this.modal.element.querySelector('.js-map-container')

        const { width, depth } = manifest.bounds
        if(width !== depth) {
            this.modal.element.style.width = 'min(96vw, 1200px, '+(86*width/depth)+'vh)'
            this.modal.element.style.maxWidth = 'none'
            this.modal.element.style.height = 'auto'
            this.modal.element.style.aspectRatio = width + ' / ' + depth
        }
        if(width >= 2*depth && this.element.parentNode) {
            const pane = this.pane = document.createElement('div')
            pane.classList.add('island-viewport')
            this.element.before(pane)
            pane.append(this.element)
            this.context.onDispose(() => pane.replaceWith(this.element))
        }
        this.setTrigger()
        this.setInputs()

        this.listen(this.modal.events, 'open', () =>
        {
            if(!this.initiated)
                this.init()

            for(const refresh of this.locations.refresh) refresh()
            this.texture.update()
            if(this.pane) requestAnimationFrame(() => {
                const { x } = this.worldToMap(this.game.physicalVehicle.position)
                this.pane.scrollLeft = x*this.pane.scrollWidth - this.pane.clientWidth/2
            })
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
        this.locations = {refresh:[]}
        this.locations.items = this.manifest.locations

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
            
            if(this.game.respawns.canVisit) this.locations.refresh.push(() => {
                const locked = !this.game.respawns.canVisit(item.respawnName)
                element.classList.toggle('is-locked',locked)
                element.setAttribute('aria-disabled',String(locked))
                element.title=locked ? this.game.i18n.t('map.locked') : ''
            })
            this.element.append(element)

            element.addEventListener('click', () =>
            {
                if(this.game.respawns.canVisit?.(item.respawnName) === false) return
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
        return this.game.dayCycles.intervalEvents.get('night').inInterval ? this.manifest.minimap.night : this.manifest.minimap.day
    }

    setTexture()
    {
        this.texture = {}
        this.texture.element = this.element.querySelector('.js-texture')
        this.texture.previousUrl = null
        this.context.onDispose(() => this.texture.canvas?.remove())

        this.texture.element.addEventListener('load', () =>
        {
            const image = this.texture.element
            if(!this.artwork) return image.classList.add('is-visible')
            this.texture.canvas?.remove()
            const canvas = this.texture.canvas = this.artwork(image)
            canvas.classList.add('texture','is-visible')
            image.after(canvas)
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
