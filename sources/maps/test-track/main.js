import { mobileDevice, monitor, pixelLimit } from '../../engine/core/Performance.ts'
import { createApp } from 'vue'
import { createPinia, disposePinia } from 'pinia'
import { useTelemetry } from '../../ui/store.ts'
import TrackHud from '../../ui/TrackHud.vue'
import { I18n } from '../../Game/I18n.js'
import * as T from 'three/webgpu'
import { GameEngine } from '../../engine/core/GameEngine.ts'
import { MapManager } from '../../world/map/MapManager.ts'
import { Ticker } from '../../Game/Ticker.js'
import { Physics } from '../../Game/Physics/Physics.js'
import { PhysicsVehicle } from '../../Game/Physics/PhysicsVehicle.js'
import { su7 } from '../../data/vehicles.js'
import { buildRoad, bindStatic, checkpoints, spawn, trackEnvironment } from './layout.js'
import { buildScene, makeStream } from './scene.js'

const $ = selector => document.querySelector(selector)
const status = $('#status')
const i18n = new I18n()
document.title = i18n.t('track.title') + ' · Cheng World'
status.textContent = i18n.t('track.loading')
const ticker = new Ticker()
const engine = new GameEngine(ticker)

function controls(game, reset, select, signal) {
    const keys = new Set()
    const pinia = createPinia()
    const hud = useTelemetry(pinia)
    const app = createApp(TrackHud, {
        language: i18n.language,
        points: checkpoints.map(p => p.id),
        onReset: reset, onSelect: select,
        onPress: (key,down) => down ? keys.add(key) : keys.delete(key)
    })
    app.use(pinia)
    app.mount('#track-ui')
    signal.addEventListener('abort', () => {
        app.unmount()
        disposePinia(pinia)
    }, {once: true})
    window.addEventListener('keydown', e => {
        if (e.code === 'Space') e.preventDefault()
        if (!e.repeat && e.code === 'KeyR') reset()
        keys.add(e.code)
    }, {signal})
    window.addEventListener('keyup', e => keys.delete(e.code), {signal})
    window.addEventListener('blur', () => keys.clear(), {signal})
    const pressed = (...names) => Number(names.some(name => keys.has(name)))
    return {
        hud,
        poll() {
            const p = game.player
            p.braking = pressed('Space')
            p.accelerating = p.braking ? 0 : pressed('KeyW','ArrowUp') - pressed('KeyS','ArrowDown')
            p.steering = pressed('KeyA','ArrowLeft') - pressed('KeyD','ArrowRight')
            p.boosting = pressed('ShiftLeft','ShiftRight')
        }
    }
}

function drawRoute(road, position) {
    const ctx = $('#route').getContext('2d')
    ctx.clearRect(0,0,324,246)
    ctx.save()
    ctx.translate(162,123)
    ctx.scale(0.87,0.87)
    ctx.beginPath()
    for (const p of road.centers) ctx.lineTo(p.x,p.z)
    ctx.closePath()
    ctx.lineWidth = 10
    ctx.strokeStyle = '#accbd5'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(position.x,position.z,14,0,2*Math.PI)
    ctx.fillStyle = '#ff9c4f'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#132b38'
    ctx.stroke()
    ctx.restore()
}

async function start() {
    const RAPIER = await import('@dimforge/rapier3d')
    const renderer = new T.WebGPURenderer({canvas: $('#view'), antialias: true})
    await renderer.init()
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(62,1,0.08,420)
    const road = buildRoad()
    const game = {
        RAPIER, ticker, debug: { active: false },
        player: { suspensions: Array(4).fill('low') },
        objects: { add: (_, desc) => ({physical: game.physics.getPhysical(desc)}) },
        audio: { groups: new Map([['hitDefault', { playRandomNext() {} }]]) }
    }
    engine.mount('renderer', ({onDispose}) => onDispose(() => renderer.dispose()))
    game.physics = engine.mount('physics', ctx => new Physics(game,ctx))
    const manager = new MapManager('test-track')
    let index = 0
    const points = new Map(checkpoints.map(point => [point.id, spawn(road,point)]))
    const stream = makeStream(game,scene)
    game.environment = trackEnvironment(road,stream)
    const vehicle = game.physicalVehicle = new PhysicsVehicle(game)
    vehicle.fitVehicle(su7.fit)
    const reset = () => manager.reset()
    const controller = new AbortController()
    const input = controls(game,reset,i => { index = i; reset() },controller.signal)
    const adapter = {
        manifest: {
            id: 'test-track', defaultSpawn: checkpoints[0].id,
            bounds: {centerX:0,centerZ:0,width:384,depth:320},
            minimap: {day:'canvas',night:'canvas'},
            locations: checkpoints.map(p => ({respawnName:p.id,offset:{x:0,y:0}}))
        },
        mount() { this.reset() },
        reset() {
            const {position,yaw} = points.get(checkpoints[index].id)
            stream.update(position.x, position.z)
            vehicle.moveTo(position,yaw)
            input.hud.checkpoint = index
        }
    }
    manager.register(adapter)
    const map = manager.select()
    manager.validateSpawns({getDefault: () => points.get(map.manifest.defaultSpawn), getByName: name => points.get(name)})
    engine.mount('track', ({loop,onDispose}) => {
        onDispose(() => controller.abort())
        onDispose(bindStatic(game, road))
        const model = buildScene(scene,road)
        onDispose(model.dispose)
        onDispose(() => stream.dispose())
        const stats = monitor(renderer, () => stream.count + ' tiles · ' + game.physics.world.bodies.len() + ' bodies')
        onDispose(() => stats?.dispose())
        manager.mount(scene,vehicle)
        const mobile = mobileDevice(navigator.userAgent, navigator.maxTouchPoints)
        const resize = () => {
            camera.aspect = innerWidth / innerHeight
            camera.updateProjectionMatrix()
            renderer.setPixelRatio(Math.min(devicePixelRatio, pixelLimit(mobile, mobile), 1.6))
            renderer.setSize(innerWidth,innerHeight,false)
        }
        resize()
        window.addEventListener('resize', resize, {signal:controller.signal})
        onDispose(loop.onTick(2, () => {
            input.poll()
            const {x,y,z} = vehicle.position
            if (Math.max(Math.abs(x),Math.abs(z)) > 235 || y < game.environment.resetBelow) return reset()
            const velocity = vehicle.chassis.physical.body.linvel()
            stream.update(x,z,velocity.x,velocity.z)
        }))
        const target = new T.Vector3(), forward = new T.Vector3()
        let next = 0
        onDispose(loop.onTick(998, () => {
            const pose = vehicle.renderPose
            model.car.position.copy(pose.position)
            model.car.quaternion.copy(pose.quaternion)
            const height = game.environment.groundHeight(pose.position)
            model.shade.position.copy(pose.position).setY(height + 0.045)
            model.shade.quaternion.copy(pose.quaternion)
            model.wheels.forEach((wheel,i) => {
                wheel.position.y = -(vehicle.wheels.items[i].suspensionLength ?? 0.74)
            })
            forward.copy(pose.forward).setY(0).normalize()
            camera.position.copy(pose.position).addScaledVector(forward,-7.4)
            camera.position.y += 2.65
            target.copy(pose.position).addScaledVector(forward,5)
            camera.lookAt(target)
            renderer.render(scene,camera)
            stats?.update()
            if (ticker.elapsed >= next) {
                next = ticker.elapsed + 0.09
                input.hud.$patch({
                    speed: Math.round(vehicle.xzSpeed * 3.6), height,
                    length: Math.round(road.length), chunks: stream.count
                })
                drawRoute(road,pose.position)
                status.hidden = true
            }
        }))
    })
    await engine.loop.start(renderer)
    if (import.meta.hot) import.meta.hot.dispose(() => engine.dispose())
}

start().catch(async error => {
    status.textContent = i18n.t('track.failed') + ' · ' + error.message
    console.error(error)
    await engine.dispose()
})
