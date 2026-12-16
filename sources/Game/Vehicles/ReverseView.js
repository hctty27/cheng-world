import { renderOutput, texture } from 'three/tsl'
import * as THREE from 'three/webgpu'

// Holding reverse while still moving forward applies the brakes first.
// Keep the camera on during a backwards coast, without triggering it on a collision.
export function reverseEngaged(previous, throttle, speed)
{
    if(throttle < 0) return speed <= (previous ? 1 : 0.5)
    return previous && speed < -0.2
}

// Allow a short pause between manoeuvres. Keep the display while creeping forward.
export function parkingVisible(previous, reverse, speed, idleSeconds)
{
    return reverse || Boolean(previous && speed * 3.6 < 10 && (Math.abs(speed) > 0.1 || idleSeconds < 3))
}

const pitch = 0.48
const height = 0.88

const fov = 76

// Keep a single readback in flight per camera. Both widths align to WebGPU's
// 256-byte rows. The same composite drives the in-car display and zoom panel.
class Feed
{
    constructor(camera, width, height)
    {
        this.camera = camera
        this.sceneTarget = new THREE.RenderTarget(width, height, { type: THREE.HalfFloatType })
        this.target = new THREE.RenderTarget(width, height, { depthBuffer: false })
        this.quad = new THREE.QuadMesh(new THREE.NodeMaterial())
        this.quad.material.fragmentNode = renderOutput(texture(this.sceneTarget.texture), THREE.NoToneMapping, THREE.SRGBColorSpace)
        this.canvas = document.createElement('canvas')
        this.canvas.width = width
        this.canvas.height = height
        this.context = this.canvas.getContext('2d')
    }

    async capture(renderer, scene)
    {
        const { width, height } = this.target
        renderer.setRenderTarget(this.sceneTarget)
        renderer.render(scene, this.camera)
        renderer.setRenderTarget(this.target)
        this.quad.render(renderer)
        const data = await renderer.readRenderTargetPixelsAsync(this.target, 0, 0, width, height)
        const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, width * height * 4)
        this.context.putImageData(new ImageData(pixels, width, height), 0, 0)
    }

    draw(ctx, x, y, flipY, mirror = false, scale = 1)
    {
        const { width, height } = this.canvas
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(scale, scale)
        ctx.translate(mirror ? width : 0, flipY ? height : 0)
        ctx.scale(mirror ? -1 : 1, flipY ? -1 : 1)
        ctx.drawImage(this.canvas, 0, 0)
        ctx.restore()
    }
}

export class ReverseView
{
    constructor(game)
    {
        this.game = game
        this.panel = game.domElement.querySelector('.js-parking')
        this.canvas = this.panel.querySelector('canvas')
        this.ctx = this.canvas.getContext('2d')
        this.generation = 0
        this.rear = new Feed(new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 60), 640, 360)
        this.panel.addEventListener('click', () => this.zoom(!this.expanded))
        game.canvasElement.addEventListener('click', event =>
        {
            const driving = game.view.driving
            if(!driving.parking || !driving.wantsCabin() || !driving.cockpit) return
            const ray = new THREE.Raycaster()
            const rect = game.canvasElement.getBoundingClientRect()
            ray.setFromCamera({
                x: 2 * (event.clientX - rect.left) / rect.width - 1,
                y: 1 - 2 * (event.clientY - rect.top) / rect.height
            }, game.view.camera)
            if(ray.intersectObject(driving.cockpit.console.mesh).length) this.zoom(!this.expanded)
        })
    }

    zoom(expanded)
    {
        this.expanded = expanded
        this.panel.setAttribute('aria-expanded', String(expanded))
        this.panel.hidden = !this.visible || (!expanded && !this.floating)
    }

    show(visible)
    {
        this.visible = visible
        this.generation++
        this.nextFrame = 0
        this.failed = false
        this.ready = false
        this.zoom(false)
    }

    update(driving)
    {
        const { game } = this
        const { ticker, vehicles, physicalVehicle, viewport, inputs } = game
        const playing = inputs.filters.has('wandering') || inputs.filters.has('racing')
        if(!playing || ticker.elapsed < this.nextFrame) return
        const low = game.quality.level === 1
        this.nextFrame = ticker.elapsed + 1 / (low ? 20 : 24)
        const cockpit = driving.wantsCabin() ? driving.cockpit : null
        const floating = !cockpit || viewport.width / viewport.height < 1.66 || viewport.height < 600
        if(floating !== this.floating)
        {
            this.floating = floating
            this.zoom(this.expanded)
        }
        const { fit } = vehicles.current
        const pose = physicalVehicle.renderPose
        const rear = this.rear.camera
        rear.position.copy(pose.position).addScaledVector(driving.forward, fit.trail[0] + 0.14)
        rear.position.y += height - (fit.radius - fit.wheelY)
        rear.rotation.set(-pitch, driving.yaw + Math.PI, 0, 'YXZ')
        if(!low)
        {
            // Clip the canopy and roofs above the car to keep the parking space visible.
            this.top ??= new Feed(new THREE.OrthographicCamera(-2, 2, 3.375, -3.375, 3.45, 12), 320, 540)
            const top = this.top.camera
            top.position.copy(pose.position)
            top.position.y += 4
            top.up.copy(driving.forward)
            top.lookAt(pose.position)
        }

        // Compose with current instruments before rendering the cockpit. The async
        // capture only supplies images for the next frame, never writes to the map.
        if(this.fit !== fit || this.low !== low)
        {
            this.fit = fit
            this.low = low
            this.ready = false
            this.generation++
        }
        this.draw(cockpit, low)
        if(this.failed || this.pending) return
        this.pending = true
        const generation = this.generation
        this.capture({ cockpit, low }).then(() =>
        {
            if(generation === this.generation) this.ready = true
        }).catch(error =>
        {
            if(generation !== this.generation) return
            console.warn('Parking video unavailable', error)
            this.failed = true
            this.ready = false
            this.nextFrame = 0
        }).finally(() => { this.pending = false })
    }

    async capture({ cockpit, low })
    {
        const { scene, rendering, world } = this.game
        const { renderer } = rendering
        const chassis = world.visualVehicle.parts.chassis
        const target = renderer.getRenderTarget()
        const visible = chassis.visible
        const cabin = cockpit?.root.visible
        const jobs = []
        try
        {
            if(cockpit) cockpit.root.visible = false
            chassis.visible = false
            jobs.push(this.rear.capture(renderer, scene))
            if(!low)
            {
                chassis.visible = true
                jobs.push(this.top.capture(renderer, scene))
            }
        }
        finally
        {
            renderer.setRenderTarget(target)
            chassis.visible = visible
            if(cockpit) cockpit.root.visible = cabin
        }
        await Promise.all(jobs)
    }

    draw(cockpit, low)
    {
        const { ctx, game } = this
        const flip = !game.rendering.renderer.backend.isWebGPUBackend
        const left = low ? 0 : 320
        const kmh = Math.round(game.physicalVehicle.xzSpeed * 3.6)
        const gear = game.view.driving.reversing ? 'R' : kmh > 0 || game.player.accelerating > 0 ? 'D' : 'N'
        ctx.fillStyle = '#101923'
        ctx.fillRect(0, 0, 960, 540)
        ctx.textAlign = 'center'
        ctx.font = 'bold 30px sans-serif'
        if(this.ready)
        {
            if(!low)
            {
                this.top.draw(ctx, 0, 0, flip)
                ctx.fillStyle = '#08121eee'
                ctx.beginPath()
                ctx.roundRect(86, 18, 148, 49, 24)
                ctx.fill()
                ctx.fillStyle = '#f1f6ff'
                ctx.fillText(game.i18n.t('view.surround'), 160, 53)
            }
            // Fill the entire display with the rear camera on lower-end devices.
            ctx.save()
            ctx.beginPath()
            ctx.rect(left, 0, 960 - left, 540)
            ctx.clip()
            this.rear.draw(ctx, left / 2, 0, flip, true, 1.5)
            ctx.restore()
        }
        else
        {
            ctx.fillStyle = '#eef5fc'
            ctx.fillText(this.failed ? game.i18n.t('view.cameraUnavailable') : '…', 480, 270)
        }

        ctx.fillStyle = '#08121ee0'
        ctx.beginPath()
        ctx.roundRect(left + 18, 18, 310, 52, 26)
        ctx.roundRect(730, 18, 210, 52, 26)
        ctx.fill()
        ctx.fillStyle = '#71f7dc'
        ctx.fillText(gear, left + 54, 55)
        ctx.textAlign = 'left'
        ctx.fillStyle = '#ffffff'
        ctx.fillText(game.i18n.t('view.rear'), left + 90, 55, 221)
        ctx.textAlign = 'right'
        ctx.fillText(kmh + ' km/h', 870, 55)
        ctx.strokeStyle = '#e9f3ff'
        ctx.lineWidth = 4
        for(const x of [-1, 1])
            for(const y of [-1, 1])
            {
                ctx.beginPath()
                ctx.moveTo(905 + x * 4, 44 + y * 13)
                ctx.lineTo(905 + x * 13, 44 + y * 13)
                ctx.lineTo(905 + x * 13, 44 + y * 4)
                ctx.stroke()
            }
        if(cockpit)
        {
            cockpit.console.ctx.drawImage(this.canvas, 0, 0, 640, 384)
            cockpit.console.texture.needsUpdate = true
        }
    }
}
