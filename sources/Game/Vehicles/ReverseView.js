import { renderOutput, texture } from 'three/tsl'
import * as THREE from 'three/webgpu'
import { clearances, warningBand } from './ParkingRadar.js'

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

// Bicycle-model guide projected onto level ground. X is positive on the car's right.
// The rear image is mirrored, so a right turn curves to the right on the display.
export function guidePoint(distance, side, curvature, halfWidth, focalLength)
{
    const angle = curvature * distance
    const x = Math.abs(curvature) < 0.0001 ? 0 : (1 - Math.cos(angle)) / curvature
    const z = Math.abs(curvature) < 0.0001 ? distance : Math.sin(angle) / curvature
    const lateral = x + side * halfWidth * Math.cos(angle)
    const depth = z - side * halfWidth * Math.sin(angle)
    const scale = focalLength / (depth * Math.cos(pitch) + height * Math.sin(pitch))
    return [ lateral * scale, (height * Math.cos(pitch) - depth * Math.sin(pitch)) * scale ]
}

const colors = ['#526072', '#55faba', '#ffce54', '#ff585e']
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

    draw(ctx, x, y, flipY, mirror = false)
    {
        const { width, height } = this.canvas
        ctx.save()
        ctx.translate(x + (mirror ? width : 0), y + (flipY ? height : 0))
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
        this.nextFrame = this.nextTone = 0
        this.band = 0
        this.failed = false
        this.ready = false
        this.zoom(false)
    }

    update(driving)
    {
        const { game } = this
        const { ticker, world, vehicles, physicalVehicle, viewport, inputs } = game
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
        const distances = clearances(game, driving.forward, driving.right)
        const nearest = Math.min(...distances)
        const band = warningBand(nearest)
        if(band && (band !== this.band || ticker.elapsed >= this.nextTone))
        {
            game.audio.parkingTone(band === 3)
            this.nextTone = ticker.elapsed + [0, 0.82, 0.4, 0.2][band]
        }
        this.band = band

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
        this.draw({ distances, nearest, band, fit, cockpit, low, steering: world.visualVehicle.wheels.steering })
        if(this.failed || this.pending) return
        this.pending = true
        const generation = this.generation
        this.capture({ cockpit, low }).then(() =>
        {
            if(generation === this.generation) this.ready = true
        }).catch(error =>
        {
            if(generation !== this.generation) return
            console.warn('Parking video unavailable, keeping radar', error)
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

    draw({ distances, nearest, band, fit, cockpit, low, steering })
    {
        const { ctx, game } = this
        const kmh = Math.round(game.physicalVehicle.xzSpeed * 3.6)
        const gear = game.view.driving.reversing ? 'R' : kmh > 0 || game.player.accelerating > 0 ? 'D' : 'N'
        const flip = !game.rendering.renderer.backend.isWebGPUBackend
        const surround = this.ready && !low
        ctx.fillStyle = '#101923'
        ctx.fillRect(0, 0, 960, 540)
        if(surround) this.top.draw(ctx, 0, 0, flip)
        else this.schematic(fit)
        this.arcs(distances, fit)
        if(this.ready)
        {
            this.rear.draw(ctx, 320, 90, flip, true)
            this.guides(fit, steering)
        }
        ctx.fillStyle = '#08121eee'
        ctx.beginPath()
        ctx.roundRect(86, 18, 148, 49, 24)
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.font = 'bold 28px sans-serif'
        ctx.fillStyle = '#f1f6ff'
        ctx.fillText(game.i18n.t(surround ? 'view.surround' : 'view.radar'), 160, 53)
        ctx.fillStyle = '#71f7dc'
        ctx.font = 'bold 44px sans-serif'
        ctx.fillText(gear, 373, 60)
        ctx.textAlign = 'left'
        ctx.font = 'bold 32px sans-serif'
        ctx.fillStyle = '#fff'
        ctx.fillText(game.i18n.t(this.ready ? 'view.rear' : 'view.sensors'), 421, 57)
        ctx.textAlign = 'right'
        ctx.fillText(kmh + ' km/h', 921, 57)
        ctx.fillStyle = band ? colors[band] : '#c3d4e3'
        ctx.textAlign = 'left'
        ctx.fillText(game.i18n.t('view.sensors'), 354, 507)
        ctx.textAlign = 'right'
        ctx.fillText(band ? nearest.toFixed(1) + ' m' : '—', 831, 507)
        ctx.strokeStyle = '#e9f3ff'
        ctx.lineWidth = 5
        for(const x of [-1, 1])
            for(const y of [-1, 1])
            {
                ctx.beginPath()
                ctx.moveTo(902 + x * 6, 495 + y * 19)
                ctx.lineTo(902 + x * 19, 495 + y * 19)
                ctx.lineTo(902 + x * 19, 495 + y * 6)
                ctx.stroke()
            }
        if(cockpit)
        {
            cockpit.console.ctx.drawImage(this.canvas, 0, 0, 640, 384)
            cockpit.console.texture.needsUpdate = true
        }
    }

    schematic(fit)
    {
        const [length, , width] = fit.colliders[2]
        const ctx = this.ctx
        ctx.fillStyle = '#233341'
        ctx.fillRect(0, 0, 320, 540)
        ctx.fillStyle = '#c6c7c6'
        ctx.beginPath()
        ctx.roundRect(160 - width * 80, 270 - length * 80, width * 160, length * 160, 35)
        ctx.fill()
        ctx.fillStyle = '#13202e'
        ctx.beginPath()
        ctx.roundRect(160 - width * 67, 190, width * 134, 155, 25)
        ctx.fill()
        ctx.fillStyle = '#ff625d'
        ctx.fillRect(128, 270 + length * 80 - 12, 64, 5)
    }

    arcs(distances, fit)
    {
        const ctx = this.ctx
        const [length, , width] = fit.colliders[2]
        ctx.save()
        ctx.translate(160, 270)
        ctx.lineCap = 'round'
        for(let i = 0; i < 8; i++)
        {
            const angle = i * Math.PI / 4 - Math.PI / 2
            const band = warningBand(distances[i])
            if(!band) continue
            for(let n = 0; n <= 3 - band; n++)
            {
                ctx.beginPath()
                ctx.ellipse(0, 0, width * 80 + 25 + n * 15, length * 80 + 30 + n * 15, 0, angle - 0.32, angle + 0.32)
                ctx.lineWidth = 13
                ctx.strokeStyle = '#0008'
                ctx.stroke()
                ctx.lineWidth = 8
                ctx.strokeStyle = colors[band]
                ctx.stroke()
            }
        }
        ctx.restore()
    }

    guides(fit, steering)
    {
        const ctx = this.ctx
        const focal = 180 / Math.tan(THREE.MathUtils.degToRad(fov / 2))
        const curvature = -Math.tan(steering) / (2 * fit.x)
        const point = (d, side) => guidePoint(d, side, curvature, fit.colliders[0][2], focal)
        ctx.save()
        ctx.beginPath()
        ctx.rect(320, 90, 640, 360)
        ctx.clip()
        ctx.translate(640, 270)
        ctx.lineJoin = ctx.lineCap = 'round'
        for(const [from, to, color] of [[0.4, 1, colors[3]], [1, 2, colors[2]], [2, 4, colors[1]]])
        {
            ctx.beginPath()
            for(const side of [-1, 1])
            {
                ctx.moveTo(...point(from, side))
                for(let i = 1; i <= 16; i++)
                    ctx.lineTo(...point(from + (to - from) * i / 16, side))
                ctx.lineTo(...point(to, side * 0.68))
            }
            ctx.lineWidth = 10
            ctx.strokeStyle = '#0008'
            ctx.stroke()
            ctx.lineWidth = 6
            ctx.strokeStyle = color
            ctx.stroke()
        }
        ctx.restore()
    }
}
