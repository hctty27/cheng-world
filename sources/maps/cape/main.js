import { closestRoute, routeSpawn, routeArea, groundHeight, inBay } from './routes.ts'
import { streets, district, parked, garden, townY } from './town.ts'
import { createApp, reactive } from 'vue'
import * as T from 'three/webgpu'
import { GameEngine } from '../../engine/core/GameEngine.ts'
import { mobileDevice, monitor, pixelLimit } from '../../engine/core/Performance.ts'
import { releaseAssets } from '../../engine/resources/releaseAssets.js'
import { MapManager } from '../../world/map/MapManager.ts'
import { dryEnvironment } from '../../world/map/MapEnvironment.ts'
import { ResourcesLoader } from '../../Game/ResourcesLoader.js'
import { Physics } from '../../Game/Physics/Physics.js'
import { PhysicsVehicle } from '../../Game/Physics/PhysicsVehicle.js'
import { Ticker } from '../../Game/Ticker.js'
import { su7 } from '../../data/vehicles.js'
import { bindRoad } from './physics.js'
import { createMapProjection } from '../../world/map/MapProjection.ts'
import { buildRoad, manifest, nearest, stations } from './layout.ts'
import { landscape } from './landscape.js'
import { buildCar } from './car.js'
import Hud from './Hud.vue'

const status = document.querySelector('#status')
const ticker = new Ticker()
const engine = new GameEngine(ticker)

function minimap(road, points) {
    const map = document.createElement('canvas')
    map.width = 1120
    map.height = 800
    const ctx = map.getContext('2d')
    ctx.fillStyle = '#185264'
    ctx.fillRect(0, 0, 1120, 800)
    ctx.translate(560, 400)
    ctx.scale(2, 2)
    ctx.beginPath()
    for (const p of road.centers) ctx.lineTo(p.x, p.z)
    ctx.closePath()
    ctx.fillStyle = '#418373'
    ctx.fill()
    ctx.lineWidth = 9
    ctx.strokeStyle = '#ffeec6'
    ctx.stroke()
    ctx.lineWidth = 7
    ctx.strokeStyle = '#ffb573'
    for (const route of road.routes) {
        ctx.beginPath()
        for (const p of route.centers) ctx.lineTo(p.x, p.z)
        ctx.stroke()
    }
    ctx.fillStyle = '#ffbf72'
    for (const [x, z, u, v] of streets) ctx.fillRect(x, z, u - x, v - z)
    ctx.fillStyle = '#418373'
    ctx.fillRect(garden[0], garden[1], garden[2] - garden[0], garden[3] - garden[1])
    for (const { position: p } of points) {
        ctx.beginPath()
        ctx.arc(p.x, p.z, 6, 0, Math.PI * 2)
        ctx.fillStyle = '#ffa553'
        ctx.fill()
    }
    const screen = document.querySelector('#route').getContext('2d')
    return {
        manifest,
        textureUrl: map.toDataURL(),
        worldToMap: createMapProjection(manifest.bounds),
        draw({ position, forward }) {
            const local = position.x > -145 && position.x < -40 && position.z > 34 && position.z < 156
            if (local) screen.drawImage(map, 172, 458, 408, 288, 0, 0, 418, 296)
            else screen.drawImage(map, 0, 0, 418, 296)
            screen.save()
            if (local) screen.translate(((388 + position.x * 2) * 418) / 408, ((position.z * 2 - 58) * 296) / 288)
            else screen.translate(209 + (position.x * 418) / 560, 148 + (position.z * 296) / 400)
            screen.rotate(Math.atan2(forward.z, forward.x))
            screen.beginPath()
            screen.moveTo(18, 0)
            screen.lineTo(-12, 12)
            screen.lineTo(-7, 0)
            screen.lineTo(-12, -12)
            screen.closePath()
            screen.lineWidth = 4
            screen.strokeStyle = 'white'
            screen.fillStyle = '#ff4d1b'
            screen.fill()
            screen.stroke()
            screen.restore()
        }
    }
}

async function initRenderer(canvas) {
    const renderer = new T.WebGPURenderer({ canvas, antialias: true })
    await renderer.init()
    if (!renderer.backend.isWebGPUBackend) return renderer

    // Some older WebGPU implementations accept an adapter but reject the identity
    // swizzle used by Three's render targets. Probe it before the first frame.
    const probe = renderer.backend.device.createTexture({
        size: [1, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING
    })
    try {
        probe.createView({ swizzle: 'rgba' })
        return renderer
    } catch (error) {
        if (!(error instanceof TypeError)) throw error
        console.warn('Cape Bay: incompatible WebGPU texture view, using WebGL2.', error)
    } finally {
        probe.destroy()
    }
    // A canvas with a WebGPU context cannot also supply a WebGL2 context.
    await renderer.dispose()
    const replacement = canvas.cloneNode(false)
    canvas.replaceWith(replacement)
    const fallback = new T.WebGPURenderer({ canvas: replacement, antialias: true, forceWebGL: true })
    await fallback.init()
    return fallback
}

async function start() {
    const RAPIER = await import('@dimforge/rapier3d')
    const renderer = await initRenderer(document.querySelector('#ocean'))
    const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(60, 1, 0.045, 1450)
    const atlas = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1450)
    const mobile = mobileDevice(navigator.userAgent, navigator.maxTouchPoints)
    renderer.shadowMap.enabled = !mobile
    const road = buildRoad(),
        points = stations(road)
    const option = (id) => {
        const route = road.routes.find((r) => r.id === id)
        return {
            id,
            label: route.name,
            name: route.name,
            note: route.note,
            length: Math.round(route.length),
            ...routeSpawn(route)
        }
    }
    const branches = [
        [
            {
                label: '钟楼广场',
                name: '钟楼广场',
                note: '绕行钟楼 · 探索海风街',
                position: { x: -112, y: 5.45, z: 85 },
                yaw: Math.PI / 2
            },
            {
                label: '海边停车场',
                name: '帆影港停车场',
                note: '靠海一侧 · 停进白线内',
                position: { x: -126, y: 5.45, z: 134 },
                yaw: 0
            },
            option('garage')
        ],
        [option('beach')],
        [option('beach'), option('tunnel')],
        [option('ridge')],
        [option('brook')]
    ]
    const departures = points.map((p, i) => [{ ...p, label: '环岛路' }, ...branches[i]])
    const state = reactive({
        departures,
        paths: {},
        overview: true,
        selected: 0,
        driver: false,
        length: Math.round(road.length),
        speed: 0,
        area: '',
        parked: false,
        departure: 0,
        pins: []
    })
    const game = {
        RAPIER,
        ticker,
        scene,
        rendering: { renderer },
        quality: { level: mobile ? 1 : 0 },
        debug: { active: false },
        player: { steering: 0, accelerating: 0, braking: 1, boosting: 0, suspensions: Array(4).fill('low') },
        objects: { add: (_, desc) => ({ physical: game.physics.getPhysical(desc) }) },
        domElement: document.body,
        dayCycles: { properties: { electricField: { value: 0 } } },
        audio: { groups: new Map([['hitDefault', { playRandomNext() {} }]]) },
        respawns: { items: new Map(points.map((p) => [p.id, { ...p, name: p.id }])) },
        i18n: { language: 'zh-CN', t: (key) => points.find((p) => 'map.' + p.id === key)?.name ?? key },
        environment: dryEnvironment({
            groundHeight: (p) => (district(p.x, p.z) ? townY : groundHeight(road, p)),
            resetBelow: 0
        })
    }
    const loader = (game.resourcesLoader = new ResourcesLoader(game))
    engine.mount('render', ({ onDispose }) => {
        onDispose(() => renderer.dispose())
        onDispose(() => loader.dispose())
        onDispose(() => {
            scene.traverse((o) => {
                if (o.isDirectionalLight) o.shadow.dispose()
            })
            releaseAssets([scene])
        })
    })
    game.physics = engine.mount('physics', (ctx) => new Physics(game, ctx))
    const vehicle = (game.physicalVehicle = new PhysicsVehicle(game))
    vehicle.fitVehicle(su7.fit)
    vehicle.chassis.physical.body.enableCcd(true)
    const manager = new MapManager(manifest.id)
    const animate = landscape(scene, road)
    const car = await buildCar(game)
    const held = new Set()
    const actions = {
        select(i) {
            state.departure = 0
            state.selected = i
            manager.reset()
        },
        depart(i) {
            state.departure = i
            manager.reset()
        },
        start() {
            held.clear()
            state.overview = false
            car.reset()
        },
        map() {
            if (!state.overview) manager.reset()
            state.overview = true
        },
        view() {
            state.driver = !state.driver
            resize()
        },
        reset() {
            manager.reset()
        },
        hold(key, event) {
            event.currentTarget.setPointerCapture(event.pointerId)
            held.add(key)
        },
        release(key) {
            held.delete(key)
        }
    }
    const app = createApp(Hud, { state, actions })
    app.mount('#hud')
    game.map = minimap(road, points)
    function resize() {
        const aspect = innerWidth / innerHeight
        camera.aspect = aspect
        camera.fov = (state.driver ? 64 : 56) + T.MathUtils.clamp((1.35 - aspect) * 20, 0, 22)
        camera.updateProjectionMatrix()
        const w = Math.max(592, aspect * (innerHeight < 500 ? 470 : 425)),
            h = w / aspect
        atlas.left = -w / 2
        atlas.right = w / 2
        const offset = aspect < 0.88 ? 0.075 : 0.045
        atlas.top = h * (0.5 - offset)
        atlas.bottom = -h * (0.5 + offset)
        atlas.position.set(0, 570, 402)
        atlas.lookAt(0, 0, 0)
        atlas.updateProjectionMatrix()
        atlas.updateMatrixWorld()
        state.pins = points.map(({ position }) => {
            const v = new T.Vector3().copy(position).project(atlas)
            return { left: (v.x + 1) * 50 + '%', top: (1 - v.y) * 50 + '%' }
        })
        // Project the selected road over the overview, including the section under the mountain.
        state.paths = Object.fromEntries(
            road.routes.map((r) => [
                r.id,
                r.centers
                    .map((p) => {
                        const v = p.clone().project(atlas)
                        return [
                            (((v.x + 1) * innerWidth) / 2).toFixed(1),
                            (((1 - v.y) * innerHeight) / 2).toFixed(1)
                        ].join(',')
                    })
                    .join(' ')
            ])
        )
        renderer.setPixelRatio(Math.min(devicePixelRatio, pixelLimit(mobile, mobile), 1.6))
        renderer.setSize(innerWidth, innerHeight, false)
    }
    resize()
    manager.register({
        manifest,
        mount() {
            this.reset()
        },
        reset() {
            const { position, yaw } = departures[state.selected][state.departure]
            state.parked = false
            vehicle.moveTo(position, yaw)
            held.clear()
            car.reset()
        }
    })
    manager.select()
    manager.validateSpawns({ getDefault: () => points[0], getByName: (name) => points.find((p) => p.id === name) })
    engine.mount('cape', ({ loop, onDispose }) => {
        onDispose(bindRoad(game, road))
        onDispose(() => car.dispose())
        onDispose(() => app.unmount())
        const abort = new AbortController(),
            options = { signal: abort.signal }
        onDispose(() => abort.abort())
        const stats = monitor(renderer)
        onDispose(() => stats?.dispose())
        addEventListener('resize', resize, options)
        addEventListener('blur', () => held.clear(), options)
        addEventListener(
            'keydown',
            (e) => {
                if (e.ctrlKey || e.metaKey || e.altKey) return
                if (e.code === 'Space') e.preventDefault()
                if (!e.repeat) {
                    if (e.code === 'KeyM' || e.code === 'Escape') actions.map()
                    if (e.code === 'KeyC') actions.view()
                    if (e.code === 'KeyR') actions.reset()
                    if (e.code === 'Enter' && state.overview && e.target.tagName !== 'BUTTON') actions.start()
                }
                held.add(e.code)
            },
            options
        )
        addEventListener('keyup', (e) => held.delete(e.code), options)
        manager.mount(scene, vehicle)
        const down = (...keys) => Number(keys.some((k) => held.has(k)))
        onDispose(
            loop.onTick(2, () => {
                const p = game.player
                p.braking = state.overview ? 1 : down('Space')
                p.accelerating = p.braking ? 0 : down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')
                p.steering = state.overview ? 0 : down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight')
                if (
                    vehicle.position.y < 0 ||
                    Math.abs(vehicle.position.x) > 280 ||
                    Math.abs(vehicle.position.z) > 200
                )
                    manager.reset()
            })
        )
        let next = 0
        onDispose(
            loop.onTick(998, () => {
                const overview = state.overview
                scene.fog.near = overview ? 800 : 112
                scene.fog.far = overview ? 1320 : 480
                animate(ticker.elapsed)
                car.update(camera, overview ? 'map' : state.driver ? 'driver' : 'chase')
                renderer.render(scene, overview ? atlas : camera)
                stats?.update()
                status.hidden = true
                if (!overview && ticker.elapsed >= next) {
                    next = ticker.elapsed + 0.09
                    state.speed = Math.round(vehicle.xzSpeed * 3.6)
                    const { x, z } = vehicle.position
                    const ring = nearest(road, x, z)
                    const branch = closestRoute(road.routes, x, z)
                    state.area =
                        district(x, z) ??
                        (branch.d < ring.d && branch.d < 14
                            ? routeArea(branch.route, x, z)
                            : points.findLast((p) => p.index <= ring.index).name)
                    const f = vehicle.renderPose.forward
                    state.parked = parked(x, z, vehicle.xzSpeed, f.z) ? '帆影港' : inBay(x, z, vehicle.xzSpeed, f.x)
                    game.map.draw(vehicle.renderPose)
                }
            })
        )
    })
    await engine.loop.start(renderer)
    if (import.meta.hot) import.meta.hot.dispose(() => engine.dispose())
}

start().catch(async (error) => {
    status.hidden = false
    status.textContent = '岬湾加载失败 · ' + error.message
    console.error(error)
    await engine.dispose()
})
