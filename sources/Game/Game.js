import { sharedResources } from './sharedResources.js'
import { GameEngine } from '../engine/core/GameEngine.ts'
import * as THREE from 'three/webgpu'

import { Debug } from './Debug.js'
import { Inputs } from './Inputs/Inputs.js'
import { Physics } from './Physics/Physics.js'
import { Rendering } from './Rendering.js'
import { ResourcesLoader } from './ResourcesLoader.js'
import { Ticker } from './Ticker.js'
import { Time } from './Time.js'
import { Player } from './Player.js'
import { View } from './View.js'
import { Viewport } from './Viewport.js'
import { createMapManager } from '../maps/index.js'
import { Tracks } from './Tracks.js'
// import { Monitoring } from './Monitoring.js'
import { Lighting } from './Ligthing.js'
import { Materials } from './Materials.js'
import { Objects } from './Objects.js'
import { Fog } from './Fog.js'
import { DayCycles } from './Cycles/DayCycles.js'
import { Weather } from './Weather.js'
import { Noises } from './Noises.js'
import { Wind } from './Wind.js'
import { Explosions } from './Explosions.js'
import { YearCycles } from './Cycles/YearCycles.js'
import { Server } from './Server.js'
import { Modals } from './Modals.js'
import { PhysicsVehicle } from './Physics/PhysicsVehicle.js'
import { PhysicsWireframe } from './Physics/PhysicsWireframe.js'
import { Zones } from './Zones.js'
import { Overlay } from './Overlay.js'
import { Tornado } from './Tornado.js'
import { InteractivePoints } from './InteractivePoints.js'
import { Audio } from './Audio.js'
import { ClosingManager } from './ClosingManager.js'
import { RayCursor } from './RayCursor.js'
import { VisualVehicle } from './World/VisualVehicle.js'
import { dryEnvironment } from '../world/map/MapEnvironment.ts'
import { Water } from './Water.js'
import { Reveal } from './Reveal.js'
import { KonamiCode } from './KonamiCode.js'
import { Achievements } from './Achievements.js'
import { Notifications } from './Notifications.js'
import { Quality } from './Quality.js'
import { Menu } from './Menu.js'
import { Title } from './Title.js'
import { PreRenderer } from './PreRenderer.js'
import { I18n } from './I18n.js'
import { VehicleManager } from './Vehicles/VehicleManager.js'
import { Options } from './Options.js'
import gsap from 'gsap'
import { Map } from './Map.js'

export class Game
{
    static getInstance()
    {
        return Game.instance
    }

    constructor()
    {
        // Singleton
        if(Game.instance)
            return Game.instance

        Game.instance = this

        this.ready = this.init().catch(async error =>
        {
            await this.engine?.dispose()
            throw error
        })
    }

    async init()
    {
        // Setup
        this.domElement = document.querySelector('.game')
        this.canvasElement = this.domElement.querySelector('.js-canvas')
        document.documentElement.classList.add('is-started')

        // First batch for intro
        this.i18n = new I18n()
        this.scene = new THREE.Scene()
        this.debug = new Debug()
        this.quality = new Quality(this)
        this.server = new Server()
        this.ticker = new Ticker()
        this.engine = new GameEngine(this.ticker)
        this.time = new Time()
        this.dayCycles = new DayCycles()
        this.yearCycles = new YearCycles()
        this.inputs = new Inputs([], [ 'intro' ])
        this.audio = new Audio()
        this.notifications = new Notifications()
        this.rayCursor = new RayCursor()
        this.viewport = new Viewport(this.domElement, this.quality)
        this.modals = new Modals()
        // Mount navigation and settings before Menu and Tabs discover their elements.
        this.options = this.engine.mount('ui', context => new Options(this, context))
        this.menu = new Menu()
        this.rendering = this.engine.mount('rendering', context => new Rendering(this, context))
        this.resourcesLoader = this.engine.mount('resources', ({ onDispose }) =>
        {
            const loader = new ResourcesLoader(this)
            onDispose(() => loader.dispose())
            return loader
        })
        await this.rendering.setRenderer()
        await this.engine.loop.start(this.rendering.renderer)

        const compressed = !!import.meta.env.VITE_COMPRESSED
        this.mapManager = createMapManager()
        const map = this.mapManager.select(import.meta.env.VITE_MAP_ID || undefined)
        this.environment = map.createEnvironment?.(this) ?? dryEnvironment()
        const assets = this.mapManager.resources(sharedResources(compressed), compressed)
        this.resources = await this.resourcesLoader.load(assets.intro)
        this.vehicles = new VehicleManager(this, compressed)
        this.respawns = map.createRespawns(this.resources, import.meta.env.VITE_PLAYER_SPAWN || map.manifest.defaultSpawn)
        this.mapManager.validateSpawns(this.respawns)
        this.view = new View(this)
        this.options.connect()
        this.rendering.setPostprocessing()
        this.rendering.start()
        this.reveal = new Reveal()
        this.noises = new Noises()
        this.weather = new Weather(this)
        this.wind = new Wind(this)
        this.tracks = new Tracks()
        this.lighting = new Lighting(this)
        this.fog = new Fog(this)
        this.water = this.environment.water ? new Water(this, this.environment.water) : null
        this.materials = new Materials()
        this.objects = new Objects()
        this.explosions = new Explosions()
        this.world = map.createWorld(this)

        const { driving } = this.view
        if(driving.wantsCabin()) driving.loadCabin(true)

        // Load and init RAPIER
        const rapierPromise = import('@dimforge/rapier3d')

        // Load rest of resources
        const resourcesPromise = this.resourcesLoader.load(assets.world, (toLoad, total) =>
        {
            this.world.intro.updateProgress(1 - toLoad / total)
        })

        const [ newResources, RAPIER, vehicle ] = await Promise.all([ resourcesPromise, rapierPromise, this.vehicles.initial() ])
        this.RAPIER = RAPIER
        this.resources = { ...newResources, ...this.resources }

        this.terrain = map.createTerrain(this)
        this.physics = this.engine.mount('physics', context => new Physics(this, context))
        this.wireframe = new PhysicsWireframe()
        this.physicalVehicle = new PhysicsVehicle(this)
        this.zones = new Zones()
        this.player = new Player(this)
        this.closingManager = new ClosingManager()
        this.interactivePoints = new InteractivePoints()
        this.konamiCode = new KonamiCode()
        this.achievements = new Achievements()
        this.tornado = new Tornado()
        this.engine.mount('teleport', ({ events, onDispose }) =>
        {
            onDispose(events.on('teleport', name =>
            {
                this.player.respawn(name, () => { this.view.focusPoint.isTracking = true })
                this.modals.close()
            }))
        })
        this.map = this.engine.mount('map', context => new Map(this, context, map.manifest))
        this.title = new Title()
        // this.monitoring = new Monitoring()
        this.physicalVehicle.fitVehicle(this.vehicles.current.fit)
        this.visualVehicle = new VisualVehicle(this, vehicle.clone(), this.vehicles.current)
        this.mapManager.mount(this.world, vehicle)
        this.overlay = new Overlay()
        this.options.ui.ready = true

        // Pre-render if quality high
        if(this.quality.level === 0 && this.rendering.renderer.backend.isWebGPUBackend)
            PreRenderer.render()

        this.ticker.wait(3, async () =>
        {
            await driving.prepareStart()
            if(!this.resourcesLoader.disposed) this.reveal.updateStep(0)
        })

        // Debug achievement
        if(this.debug.active)
        {
            this.achievements.setProgress('debug', 1)
        }
    }

    reset()
    {
        // Interactive buttons
        this.inputs.interactiveButtons.clearItems()

        // Player respawn
        this.player.respawn(null, () =>
        {
            // Objects reset
            this.objects.resetAll()

            this.mapManager.reset()

            // Achievement
            gsap.delayedCall(2, () =>
            {
                this.achievements.setProgress('reset', 1)
            })
        })
    }
}
