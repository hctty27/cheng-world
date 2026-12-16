import * as THREE from 'three/webgpu'
import { ReverseView, reverseEngaged, parkingVisible } from './ReverseView.js'
import { Cockpit } from './Cockpit.js'
import { su7 } from '../../data/vehicles.js'

const modes = [ 'overhead', 'chase', 'driver' ]
const key = 'cheng-world.view'
const path = 'vehicle/su7-cockpit.glb?cb=1'
const { clamp, damp } = THREE.MathUtils

export class DrivingView
{
    constructor(game)
    {
        this.game = game
        this.mode = 'overhead'
        this.active = false
        this.inertia = 0
        this.reversing = false
        this.parking = false
        this.lastManoeuvre = -Infinity
        this.reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
        this.forward = new THREE.Vector3()
        this.right = new THREE.Vector3()
        this.anchor = new THREE.Vector3()
        this.direction = new THREE.Vector3()
        this.yaw = 0
        this.select = game.domElement.querySelector('.js-driving-view')
        this.button = game.domElement.querySelector('.js-view-trigger')
        this.status = this.button.querySelector('span')
        let saved
        try { saved = localStorage.getItem(key) }
        catch { /* Use the default when storage is blocked. */ }
        this.set(modes.includes(saved) ? saved : 'overhead', false)
        this.select.addEventListener('change', () => this.set(this.select.value))
        const cycle = () => this.set(modes[(modes.indexOf(this.mode) + 1) % modes.length])
        this.button.addEventListener('click', cycle)
        game.inputs.addActions([ { name: 'drivingView', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyC' ] } ])
        game.inputs.events.on('drivingView', action =>
        {
            if(action.trigger === 'start') cycle()
        })
        game.i18n.events.on('change', () => this.label())
    }

    label()
    {
        const next = modes[(modes.indexOf(this.mode) + 1) % modes.length]
        const title = this.game.i18n.t('view.switch') + ' · ' + this.game.i18n.t(`view.${next}`) + ' (C)'
        this.button.title = title
        this.button.setAttribute('aria-label', title)
    }

    set(mode, save = true)
    {
        this.mode = mode
        this.select.value = mode
        this.look = 0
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

    async loadCabin()
    {
        this.loading = true
        this.notify('view.loading')
        try
        {
            const { cabin } = await this.game.resourcesLoader.load([[ 'cabin', path, 'gltf' ]])
            this.cockpit = new Cockpit(cabin.scene, this.game)
            this.cockpit.visible = false
            this.game.scene.add(this.cockpit.root)
            if(this.wantsCabin()) this.notify('view.driver')
        }
        catch(error)
        {
            console.warn('Cockpit unavailable', error)
            this.game.resourcesLoader.cache.delete(path)
            if(this.wantsCabin())
            {
                this.set('chase')
                this.notify('view.failed')
            }
        }
        finally { this.loading = false }
    }

    wantsCabin()
    {
        return this.mode === 'driver' && this.game.vehicles.current === su7
    }

    follow(camera, body, dt, entering)
    {
        const { RAPIER, physics } = this.game
        this.anchor.copy(camera.position)
        this.anchor.y += 0.1
        const distance = 5.6 + Math.max(0, 1 - camera.aspect) * 2
        this.direction.copy(this.forward).multiplyScalar(-distance)
        this.direction.y = 2.55
        const length = this.direction.length()
        const ray = new RAPIER.Ray(this.anchor, this.direction.normalize())
        const hit = physics.world.castRay(ray, length, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined, undefined, body.chassis.physical.body)
        const limit = hit ? Math.max(0.75, hit.timeOfImpact - 0.25) : length
        // Pull in immediately when blocked and ease back once clear.
        this.distance = entering ? limit : Math.min(limit, damp(this.distance, length, 5, dt))
        camera.position.copy(this.anchor).addScaledVector(this.direction, this.distance)
        camera.position.y += Math.max(0, 3.5 - this.distance) * 0.8
        return Math.atan2(this.anchor.y - camera.position.y, this.distance * distance / length) + 0.105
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
        const car = game.world?.visualVehicle
        const active = Boolean(enabled && this.mode !== 'overhead' && car && game.reveal?.step >= 1 &&
            !cinematic.active && cinematic.progress === 0)
        const driver = active && this.mode === 'driver'
        const body = game.physicalVehicle
        const speed = Number.isFinite(body?.forwardSpeed) ? body.forwardSpeed : 0
        const sameCar = this.vehicle === car?.vehicle
        const reverse = driver && reverseEngaged(sameCar && this.reversing, game.player?.accelerating ?? 0, speed)
        const changeDirection = this.reversing !== reverse
        this.reversing = reverse
        const cabin = driver && this.wantsCabin()
        const parking = driver && parkingVisible(this.parking && sameCar,
            reverse, speed, game.ticker.elapsed - this.lastManoeuvre)
        if(parking && (reverse || Math.abs(speed) > 0.1)) this.lastManoeuvre = game.ticker.elapsed
        if(parking) this.rear ??= new ReverseView(game)
        if(this.parking !== parking)
            this.rear?.show(parking)
        this.parking = parking
        if(car?.antenna)
            car.antenna.head.visible = !driver
        if(cabin && !this.cockpit && !this.loading)
            this.loadCabin()

        if(this.cockpit && this.cockpit.root.visible !== cabin)
            this.cockpit.visible = cabin
        if(this.hidden && (!driver || this.hidden !== car.parts.chassis))
        {
            this.hidden.visible = true
            this.hidden = null
        }
        if(driver)
        {
            this.hidden = car.parts.chassis
            this.hidden.visible = false
        }

        const baseFov = driver ? 64 : 56
        const fov = active ? baseFov + clamp((1.35 - camera.aspect) * 20, 0, 22) : view.defaultCamera.fov
        if(camera.fov !== fov || active !== this.active)
        {
            camera.fov = fov
            camera.near = active ? 0.035 : view.defaultCamera.near
            camera.updateProjectionMatrix()
            view.speedLines.mesh.visible = !active
            game.rendering.cheapDOFPass.amount.value = active ? 0 : 0.003
        }
        const entering = !this.active || this.lastMode !== this.mode
        this.lastMode = this.mode
        this.active = active
        if(!active) return

        view.focusPoint.isTracking = true
        const dt = game.ticker.delta
        const pose = body.renderPose
        const heading = Math.atan2(-pose.forward.x, -pose.forward.z)
        const delta = heading - this.yaw
        if(entering || driver) this.yaw = heading
        else this.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-10 * dt))

        // Follow the horizontal heading, filtering suspension motion and ignoring roll.
        const height = pose.position.y
        const reset = entering || Math.abs(height - this.height) > 1 || this.vehicle !== car.vehicle
        this.vehicle = car.vehicle
        this.updateInertia(speed, game.ticker.deltaScaled ?? dt, reset || changeDirection || reverse)
        this.height = reset ? height : damp(this.height, height, 14, dt)
        this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
        this.right.set(-this.forward.z, 0, this.forward.x)
        camera.position.copy(pose.position)
        camera.position.y = this.height
        let pitch = -0.09
        if(driver)
        {
            const sedan = game.vehicles.current === su7
            camera.position.addScaledVector(this.right, sedan ? -0.26 : 0)
            camera.position.y += sedan ? -0.18 : 0.42
        }
        else
        {
            pitch = this.follow(camera, body, dt, entering)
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

        camera.rotation.set(pitch + this.inertia * 0.026, this.yaw + this.look, 0, 'YXZ')
        if(cabin && this.cockpit)
            this.cockpit.update(game, camera, this.yaw, car.wheels.steering, body.xzSpeed, this.inertia, reverse, parking)
    }
}
