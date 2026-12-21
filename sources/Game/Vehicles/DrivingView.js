import { Events } from '../Events.js'
import * as THREE from 'three/webgpu'
import { UltraCockpit } from './UltraCockpit.js'
import { ultraCabinParts } from './rigSu7Ultra.js'
import { yu7CabinParts } from './rigYu7.js'
import { Yu7Steering } from './Yu7Steering.js'
import { Yu7Displays } from './Yu7Displays.js'
import { Yu7Mirrors } from './Yu7Mirrors.js'
import { Yu7AmbientTrim } from './Yu7AmbientTrim.js'
import { ModelCockpit } from './ModelCockpit.js'
import { modelCockpitProfiles } from './modelCockpitProfiles.js'

import { drivingViewModes, isChaseView } from '../../data/drivingViewModes.js'
const key = 'cheng-world.view'
const { clamp, damp } = THREE.MathUtils
const upAxis = new THREE.Vector3(0, 1, 0)
const carToCamera = new THREE.Quaternion().setFromAxisAngle(upAxis, -Math.PI / 2)

// Holding reverse while still moving forward applies the brakes first.
// Keep R selected during a backwards coast, without triggering it on a collision.
export function reverseEngaged(previous, throttle, speed)
{
    if(throttle < 0) return speed <= (previous ? 1 : 0.5)
    return previous && speed < -0.2
}

export class DrivingView
{
    constructor(game)
    {
        this.game = game
        this.mode = 'overhead'
        this.active = false
        this.inertia = 0
        this.reversing = false
        this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
        this.forward = new THREE.Vector3()
        this.right = new THREE.Vector3()
        this.anchor = new THREE.Vector3()
        this.direction = new THREE.Vector3()
        this.seat = new THREE.Vector3()
        this.orientation = new THREE.Quaternion()
        this.lookEuler = new THREE.Euler(0, 0, 0, 'YXZ')
        this.lookQuaternion = new THREE.Quaternion()
        this.entryQuaternion = new THREE.Quaternion()
        this.yaw = 0
        this.events = new Events()
        this.button = game.domElement.querySelector('.js-view-trigger')
        this.status = this.button.querySelector('span')
        let saved
        try { saved = localStorage.getItem(key) }
        catch { /* Use the default when storage is blocked. */ }
        this.set(drivingViewModes(true).includes(saved) ? saved : 'overhead', false)
        const cycle = () => {
            const available = this.availableModes()
            this.set(available[(available.indexOf(this.mode) + 1) % available.length])
        }
        this.button.addEventListener('click', cycle)
        game.inputs.addActions([ { name: 'drivingView', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyC' ] } ])
        game.inputs.events.on('drivingView', action =>
        {
            if(action.trigger === 'start') cycle()
        })
        game.i18n.events.on('change', () => this.label())
    }

    availableModes()
    {
        return drivingViewModes(Boolean(this.game.vehicles?.current?.inlineCabin))
    }

    refreshVehicle()
    {
        if(this.mode === 'driver' && !this.wantsInlineCabin()) this.set('chase', false)
        else this.label()
    }

    label()
    {
        const available = this.availableModes()
        const next = available[(available.indexOf(this.mode) + 1) % available.length]
        const title = this.game.i18n.t('view.switch') + ' · ' + this.game.i18n.t(`view.${next}`) + ' (C)'
        this.button.title = title
        this.button.setAttribute('aria-label', title)
    }

    set(mode, save = true)
    {
        if(!this.availableModes().includes(mode)) mode = 'chase'
        const changingFraming = isChaseView(this.mode) && isChaseView(mode)
        this.mode = mode
        this.events.trigger('change', [ mode ])
        if(!changingFraming) this.look = 0
        this.label()
        this.notify('view.' + mode, save)
        if(save)
        {
            try { localStorage.setItem(key, mode) }
            catch { /* The current session still works. */ }
        }
    }

    notify(message, show = true)
    {
        clearTimeout(this.timeout)
        this.game.i18n.bind(this.status, message)
        this.status.hidden = !show
        if(show) this.timeout = setTimeout(() => this.status.hidden = true, 2200)
    }

    prepareStart()
    {
        if(this.wantsInlineCabin() && !this.reducedMotion?.matches && this.game.canvasElement)
            this.prepareGlass()
    }

    cabinOrientation(pose, heading, target = this.orientation)
    {
        if(pose.quaternion) return target.copy(pose.quaternion).multiply(carToCamera)
        return target.setFromAxisAngle(upAxis, heading)
    }

    beginEntry()
    {
        const chase = isChaseView(this.mode)
        if(this.reducedMotion?.matches || (!chase && !this.wantsInlineCabin())) return
        const { camera } = this.game.view
        const { position, forward } = this.game.physicalVehicle.renderPose
        const distance = camera.position.distanceTo(position)
        const focus = camera.getWorldDirection(new THREE.Vector3())
            .multiplyScalar(distance).add(camera.position)
        const rotation = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ')
        const angle = rotation.y - Math.atan2(-forward.x, -forward.z)
        this.entry = {
            chase, vehicle: this.game.vehicles.current, distance, focus, fov: camera.fov, pitch: rotation.x, roll: rotation.z,
            quaternion: camera.quaternion.clone(),
            turn: Math.atan2(Math.sin(angle), Math.cos(angle)),
            elapsed: 0, last: this.frameTime(), eye: new THREE.Vector3()
        }
    }

    frameTime()
    {
        const seconds = this.game.ticker.elapsed
        return Number.isFinite(seconds) ? seconds * 1000 : performance.now()
    }

    entryProgress(active)
    {
        const entry = this.entry
        if(!entry) return 1
        const now = this.frameTime()
        // Keep a slow first frame from skipping the entire approach.
        entry.elapsed += clamp(now - entry.last, 0, 1000 / 30)
        entry.last = now
        const p = entry.elapsed / (entry.chase ? 1250 : 1550)
        const valid = entry.chase ? isChaseView(this.mode) :
            this.wantsInlineCabin() && this.game.vehicles.current === entry.vehicle
        if(!active || !valid || p >= 1 || this.reducedMotion?.matches)
        {
            entry.layer?.remove()
            this.glass = null
            this.entry = null
            return 1
        }
        if(entry.chase) return p
        entry.radius = entry.distance * (1 - THREE.MathUtils.smoothstep(p, 0, 1)) ** 1.55
        if(entry.layer)
        {
            const zoom = entry.radius / entry.captureRadius
            entry.layer.style.transform = 'scale(' + (1 + (1 - zoom) * 1.25) + ')'
            entry.layer.style.opacity = String(THREE.MathUtils.smoothstep(zoom, 0.32, 1))
            if(zoom <= 0.32)
            {
                entry.layer.remove()
                entry.layer = null
            }
        }
        return p
    }

    prepareGlass()
    {
        const canvas = this.game.canvasElement
        const layer = document.createElement('canvas')
        const scale = Math.min(1, 800 / Math.max(canvas.width, canvas.height))
        layer.width = Math.max(1, Math.round(canvas.width * scale))
        layer.height = Math.max(1, Math.round(canvas.height * scale))
        const context = layer.getContext('2d', { alpha: false })
        if(!context) return
        layer.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;will-change:transform,opacity'
        layer.setAttribute('aria-hidden', 'true')
        context.fillRect(0, 0, layer.width, layer.height)
        this.glass = context
    }

    captureEntry()
    {
        const e = this.entry
        if(!e || e.chase || e.inside || e.radius > 1.85 || !e.radius) return
        e.inside = true
        const context = this.glass
        if(!context) return
        this.glass = null
        const layer = context.canvas
        context.drawImage(this.game.canvasElement, 0, 0, layer.width, layer.height)
        this.game.domElement.append(layer)
        e.layer = layer
        e.captureRadius = e.radius
    }

    approachSeat(camera, p)
    {
        const e = this.entry
        e.eye.copy(camera.position)
        this.entryQuaternion.copy(e.quaternion).slerp(camera.quaternion, THREE.MathUtils.smoothstep(p, 0, 0.96))
        camera.quaternion.copy(this.entryQuaternion)
        // Travel backwards along the lens axis from the moving seat, shrinking
        // the orbit continuously to zero without changing cameras at the glass.
        camera.position.copy(e.focus).lerp(e.eye, THREE.MathUtils.smoothstep(p, 0, 0.52))
        camera.translateZ(e.radius)
    }

    wantsInlineCabin()
    {
        return this.mode === 'driver' && Boolean(this.game.vehicles.current?.inlineCabin)
    }

    updateUltraCockpit(car, show, speed)
    {
        const chassis = car?.parts.chassis
        if(this.ultraCockpit && this.ultraCockpit.chassis !== chassis)
        {
            this.ultraCockpit.dispose()
            this.ultraCockpit = null
        }
        if(!show)
        {
            if(this.ultraCockpit) this.ultraCockpit.active = false
            return
        }
        if(!this.ultraCockpit)
        {
            const steeringWheel = chassis.getObjectByName(ultraCabinParts.steeringWheel)
            this.ultraCockpit = new UltraCockpit(chassis, steeringWheel)
        }
        this.ultraCockpit?.update(this.game, this.yaw, car.wheels.steering, speed)
    }

    updateYu7Cockpit(car, show)
    {
        const chassis = car?.parts.chassis
        if(this.yu7Cockpit && this.yu7Cockpit.chassis !== chassis)
        {
            const { steering, displays, mirrors, ambient } = this.yu7Cockpit
            steering.dispose()
            displays.dispose()
            mirrors.dispose()
            ambient.dispose()
            this.yu7Cockpit = null
        }
        if(!show)
        {
            if(this.yu7Cockpit)
            {
                const { steering, displays, mirrors, ambient } = this.yu7Cockpit
                steering.reset()
                displays.active = false
                mirrors.active = false
                ambient.hide()
            }
            return
        }
        this.yu7Cockpit ??= {
            chassis,
            steering: new Yu7Steering(chassis),
            displays: new Yu7Displays(chassis),
            mirrors: new Yu7Mirrors(chassis),
            ambient: new Yu7AmbientTrim(chassis)
        }
        const { steering, displays, mirrors, ambient } = this.yu7Cockpit
        const { ticker } = this.game
        steering.update(car.wheels.steering, ticker.deltaScaled ?? ticker.delta ?? 0)
        displays.update(this.game, this.yaw)
        mirrors.active = true
        ambient.update(this.game.dayCycles?.progress)
    }

    updateModelCockpit(car, profile, speed)
    {
        const chassis = car?.parts.chassis
        if(this.modelCockpit && this.modelCockpit.chassis !== chassis)
        {
            this.modelCockpit.dispose()
            this.modelCockpit = null
        }
        const spec = profile && modelCockpitProfiles[profile]
        if(!chassis || !spec)
        {
            if(this.modelCockpit) this.modelCockpit.active = false
            return
        }
        this.modelCockpit ??= new ModelCockpit(chassis, spec)
        this.modelCockpit.update(this.game, this.yaw, car.wheels.steering, speed)
    }

    renderMirrors()
    {
        if(this.entry || this.mode !== 'driver') return
        const profile = this.game.vehicles.current?.inlineCabin?.profile
        if(profile === 'ultra') this.ultraCockpit?.mirrors.render(this.game)
        else if(profile === 'yu7') this.yu7Cockpit?.mirrors.render(this.game)
        else if(profile && modelCockpitProfiles[profile]) this.modelCockpit?.renderMirror(this.game)
    }

    setDriverWindshield(chassis)
    {
        if(chassis === this.inlineChassis) return
        for(const [ pane, visible ] of this.inlinePanes ?? [])
            pane.visible = visible
        this.inlineChassis = chassis
        this.inlinePanes = []
        chassis?.traverse(pane =>
        {
            if(pane.name !== ultraCabinParts.windshield && pane.name !== ultraCabinParts.driverWindow &&
                pane.name !== yu7CabinParts.windshield && pane.name !== 'modelDriverGlass') return
            this.inlinePanes.push([ pane, pane.visible ])
            pane.visible = false
        })
    }

    follow(camera, body, dt, entering, progress)
    {
        const { RAPIER, physics } = this.game
        this.anchor.copy(camera.position)
        this.anchor.y += 0.1
        const far = this.mode === 'chaseFar' ? 1 : 0
        const snapFraming = entering || this.chaseBlend == null ||
            (this.reducedMotion?.matches && far !== this.chaseBlend)
        this.chaseBlend = snapFraming ? far : damp(this.chaseBlend, far, 10, dt)
        const distance = (5.6 + Math.max(0, 1 - camera.aspect) * 2) * (1 + 0.32 * this.chaseBlend)
        const elevationHeight = 2.55 + 0.6 * this.chaseBlend
        this.direction.copy(this.forward).multiplyScalar(-distance)
        this.direction.y = elevationHeight
        const followLength = this.direction.length()
        // Query the actual driving position, not every prop swept by the intro.
        const ray = new RAPIER.Ray(this.anchor, this.direction.normalize())
        const hit = physics.world.castRay(ray, followLength, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined, undefined, body.chassis.physical.body)
        const limit = hit ? Math.max(0.75, hit.timeOfImpact - 0.25) : followLength
        const previous = this.followDistance ?? this.distance
        this.followDistance = snapFraming ? limit : Math.min(limit, damp(previous, followLength, 5, dt))
        this.distance = this.followDistance
        let framing = 1
        if(this.entry?.chase)
        {
            const e = this.entry
            const align = THREE.MathUtils.smoothstep(progress, 0, 0.92)
            framing = THREE.MathUtils.smoothstep(progress, 0, 1)
            this.anchor.lerp(e.focus, 1 - THREE.MathUtils.smoothstep(progress, 0, 0.56))
            this.orbitYaw = this.yaw + e.turn * (1 - align)
            const elevation = THREE.MathUtils.lerp(-e.pitch, Math.atan2(elevationHeight, distance), framing)
            this.direction.setFromSphericalCoords(1, Math.PI / 2 - elevation, this.orbitYaw)

            // Interpolate the visible span at the target, compensating for the
            // widening lens so the framing changes monotonically on portrait screens.
            const tangent = fov => Math.tan(THREE.MathUtils.degToRad(fov / 2))
            const start = e.distance * tangent(e.fov)
            const end = followLength * tangent(this.chaseFov)
            const orbit = start * (end / start) ** framing / tangent(camera.fov)
            const correction = (this.followDistance - followLength) * THREE.MathUtils.smoothstep(progress, 0.65, 1)
            this.distance = orbit + correction
        }
        camera.position.copy(this.anchor).addScaledVector(this.direction, this.distance)
        camera.position.y += Math.max(0, 3.5 - this.distance) * 0.8
        const horizontal = Math.hypot(this.direction.x, this.direction.z) * this.distance
        return Math.atan2(this.anchor.y - camera.position.y, horizontal) + 0.105 * framing
    }

    updateInertia(speed, dt, reset)
    {
        // Use signed longitudinal acceleration. Limit impulses on bumps and teleports.
        if(reset || this.reducedMotion?.matches || dt <= 0)
            this.inertia = 0
        else
        {
            const acceleration = (speed - this.previousSpeed) / dt
            this.inertia = damp(this.inertia, clamp(acceleration / 15, -1, 1), 5, dt)
        }
        this.previousSpeed = speed
    }

    update(view, enabled)
    {
        const { game } = this
        const { camera, cinematic } = view
        const car = game.visualVehicle
        const active = Boolean(enabled && this.mode !== 'overhead' && car && game.reveal?.step >= 1 &&
            !cinematic.active && cinematic.progress === 0)
        const progress = this.entryProgress(active)
        const driver = active && this.mode === 'driver'
        const interior = driver && (!this.entry || this.entry.inside)
        const body = game.physicalVehicle
        const speed = Number.isFinite(body?.forwardSpeed) ? body.forwardSpeed : 0
        const sameCar = this.vehicle === car?.vehicle
        const reverse = driver && reverseEngaged(sameCar && this.reversing, game.player?.accelerating ?? 0, speed)
        const changeDirection = this.reversing !== reverse
        this.reversing = reverse
        const inline = interior && this.wantsInlineCabin()
        this.setDriverWindshield(inline ? car.parts.chassis : undefined)

        const baseFov = driver ? 64 : 56
        const aspectFov = baseFov + clamp((1.35 - camera.aspect) * 20, 0, 22)
        const model = driver && modelCockpitProfiles[game.vehicles.current?.inlineCabin?.profile]
        // Retain a little peripheral vision around the close yokes on phones,
        // without changing the older seats or the exterior camera.
        const portraitFov = model && camera.aspect < .72 ?
            THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(26)) / Math.max(camera.aspect, .44))) : 0
        const fov = active ? Math.max(aspectFov, portraitFov) : view.defaultCamera.fov
        const chaseEntry = this.entry?.chase
        if(chaseEntry) this.chaseFov = fov
        const lens = this.entry ? THREE.MathUtils.lerp(this.entry.fov, fov,
            THREE.MathUtils.smoothstep(progress, chaseEntry ? 0 : 0.32, 1)) : fov
        if(camera.fov !== lens || active !== this.active)
        {
            camera.fov = lens
            camera.near = active ? 0.035 : view.defaultCamera.near
            camera.updateProjectionMatrix()
            view.speedLines.mesh.visible = !active
            game.rendering.cheapDOFPass.amount.value = active ? 0 : 0.003
        }
        // Near/far is a framing change in the same chase camera. Keep its
        // collision history, smoothed heading and suspension filters intact.
        const switchingChase = isChaseView(this.lastMode) && isChaseView(this.mode)
        const entering = !this.active || (!switchingChase && this.lastMode !== this.mode)
        this.lastMode = this.mode
        this.active = active
        if(!active)
        {
            this.updateUltraCockpit(car, false)
            this.updateYu7Cockpit(car, false)
            this.updateModelCockpit(car)
            return
        }

        view.focusPoint.isTracking = true
        const dt = game.ticker.delta
        const pose = body.renderPose
        const horizontalForward = Math.hypot(pose.forward.x, pose.forward.z)
        const heading = horizontalForward > 1e-4 ? Math.atan2(-pose.forward.x, -pose.forward.z) : this.yaw
        const delta = heading - this.yaw
        if(entering || driver) this.yaw = heading
        else this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-10 * dt))

        // Driver view follows the full chassis attitude; chase stays horizontal and filters suspension motion.
        const height = pose.position.y
        const reset = entering || Math.abs(height - this.height) > 1 || this.vehicle !== car.vehicle
        this.vehicle = car.vehicle
        this.updateInertia(speed, game.ticker.deltaScaled ?? dt, reset || changeDirection || reverse)
        this.height = reset ? height : damp(this.height, height, 14, dt)
        this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
        this.right.set(-this.forward.z, 0, this.forward.x)
        this.cabinOrientation(pose, this.yaw, this.orientation)
        camera.position.copy(pose.position)
        let pitch = -0.09
        if(driver)
        {
            const inlineCabin = game.vehicles.current?.inlineCabin
            const eye = inlineCabin?.eye ?? [ 0, 0.42, 0 ]
            this.seat.set(...eye)
            if(inlineCabin) this.seat.y += car.bodyOffset?.() ?? 0
            this.seat.applyQuaternion(this.orientation)
            pitch = inlineCabin?.pitch ?? pitch
            camera.position.add(this.seat)
        }
        else
        {
            camera.position.y = this.height
            pitch = this.follow(camera, body, dt, entering, progress)
        }

        const { pointer, gamepad, filters } = game.inputs
        const playing = filters.has('wandering') || filters.has('racing')
        if(playing && pointer.isDown && pointer.touches.length !== 1)
            this.look = clamp(this.look - pointer.delta.x * 0.006, -1.15, 1.15)
        else
        {
            const stick = gamepad.joysticks.right
            this.look = damp(this.look, playing && stick.active ? -stick.x * 1.1 : 0, 9, dt)
        }

        if(driver)
        {
            this.lookEuler.set(pitch + this.inertia * 0.026, this.look, 0, 'YXZ')
            this.lookQuaternion.setFromEuler(this.lookEuler)
            camera.quaternion.copy(this.orientation).multiply(this.lookQuaternion)
        }
        else
        {
            camera.rotation.set(pitch + this.inertia * 0.026, this.yaw + this.look, 0, 'YXZ')
        }
        if(chaseEntry)
        {
            const blend = THREE.MathUtils.smoothstep(progress, 0, 1)
            camera.rotation.set(pitch + this.inertia * 0.026 * blend,
                this.orbitYaw + this.look * blend, this.entry.roll * (1 - blend), 'YXZ')
        }
        else if(this.entry)
        {
            this.approachSeat(camera, progress)
        }
        const profile = driver ? game.vehicles.current?.inlineCabin?.profile : undefined
        this.updateUltraCockpit(car, profile === 'ultra', body.xzSpeed)
        this.updateYu7Cockpit(car, profile === 'yu7')
        this.updateModelCockpit(car, profile, body.xzSpeed)
    }
}
