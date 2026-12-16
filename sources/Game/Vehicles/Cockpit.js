import { RearViewMirror } from './RearViewMirror.js'
import { CockpitMap } from './CockpitMap.js'
import * as THREE from 'three/webgpu'

// The cockpit asset is in metres, facing -Z. The exterior uses 0.653 world units per metre.
const axis = new THREE.Vector3(0, 0.4, 0.917).normalize()

export class Cockpit
{
    constructor(model, game)
    {
        this.wheel = model.getObjectByName('steeringWheel')
        if(!this.wheel)
            throw new Error('Missing steering wheel')

        this.trim = new Map()
        model.traverse(child =>
        {
            if(!child.isMesh)
                return
            const map = child.material.map
            child.material = new THREE.MeshBasicMaterial({
                map, color: map ? 0xffffff : 0x1b1c23, side: THREE.DoubleSide
            })
            this.trim.set(child.material, child.material.color.clone())
        })
        this.root = new THREE.Group()
        this.root.scale.setScalar(0.653)
        this.root.add(model)
        this.rearViewMirror = new RearViewMirror(model)
        this.root.add(this.rearViewMirror.root)
        model.position.set(0.398, -1.165, 0.005)

        // Cover the low-resolution baked screens with readable instruments.
        this.cluster = this.screen(model, 768, 144, 0.348, 0.069)
        this.cluster.mesh.position.set(-0.398, 0.922, -0.617)
        this.cluster.mesh.rotation.x = -0.25
        this.console = this.screen(model, 640, 384, 0.374, 0.233)
        this.console.mesh.position.set(0, 0.906, -0.563)
        this.console.mesh.rotation.set(-0.137, -0.07, 0)
        this.map = new CockpitMap(this.console)
        this.addLighting(model)

        // Narrow viewports crop the physical display. Reuse its canvas without another render.
        this.inset = this.console.ctx.canvas
        this.inset.className = 'cockpit-map'
        this.inset.setAttribute('aria-hidden', 'true')
        this.inset.hidden = true
        game.domElement.append(this.inset)
    }

    set visible(visible)
    {
        this.root.visible = visible
        this.inset.hidden = !visible
    }

    screen(model, width, height, w, h)
    {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        const display = new THREE.Mesh(
            new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ map: texture })
        )
        model.add(display)
        return { mesh: display, texture, ctx: canvas.getContext('2d') }
    }

    addLighting(model)
    {
        // Follow the trim at the top of each door and around the instrument binnacle.
        const left = [
            [-0.785, 0.889, 0.06], [-0.785, 0.889, -0.38], [-0.777, 0.889, -0.56],
            [-0.75, 0.89, -0.595], [-0.67, 0.89, -0.608], [-0.61, 0.89, -0.61],
            [-0.573, 0.951, -0.643], [-0.523, 0.963, -0.646], [-0.275, 0.963, -0.646],
            [-0.23, 0.95, -0.634], [-0.195, 0.89, -0.612], [-0.16, 0.89, -0.609]
        ]
        const right = [[0.16, 0.89, -0.61], [0.49, 0.89, -0.63], [0.68, 0.89, -0.61],
            [0.75, 0.89, -0.595], [0.777, 0.889, -0.56], [0.785, 0.889, -0.38], [0.785, 0.889, 0.06]]
        this.light = new THREE.MeshBasicMaterial({ color: 0x69ebff, transparent: true, depthWrite: false })
        this.halo = new THREE.MeshBasicMaterial({
            color: 0x686bff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
        })
        for(const points of [ left, right ])
        {
            const path = new THREE.CatmullRomCurve3(points.map(v => new THREE.Vector3(...v)))
            model.add(new THREE.Mesh(new THREE.TubeGeometry(path, 64, 0.003, 6), this.light))
            model.add(new THREE.Mesh(new THREE.TubeGeometry(path, 64, 0.013, 6), this.halo))
        }
    }

    update(game, camera, heading, steering, speed, inertia, reverse, parking)
    {
        this.root.position.copy(camera.position)
        this.root.rotation.y = heading
        this.root.translateZ(-0.032 * inertia)
        this.rearViewMirror.layout(camera, inertia)
        this.wheel.quaternion.setFromAxisAngle(axis, steering * 2.1)
        this.inset.hidden = parking
        if(parking)
        {
            this.map.dirty = true
            this.map.nextDraw = 0
        }
        else this.map.update(game, heading)
        const night = THREE.MathUtils.clamp(game.dayCycles.properties.electricField.value, 0, 1)
        this.light.opacity = night
        this.halo.opacity = night * 0.25
        for(const [ material, dayColor ] of this.trim)
            material.color.copy(dayColor).multiplyScalar(1 - night * 0.54)
        this.console.mesh.material.color.setScalar(1 - night * 0.32)

        const kmh = Math.round(speed * 3.6)
        const gear = reverse ? 'R' : kmh > 0 || game.player.accelerating > 0 ? 'D' : 'N'
        if(this.kmh === kmh && this.gear === gear)
            return
        this.kmh = kmh
        this.gear = gear
        const { ctx, texture } = this.cluster
        ctx.fillStyle = '#09121c'
        ctx.fillRect(0, 0, 768, 144)
        ctx.textAlign = 'center'
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 106px sans-serif'
        ctx.fillText(String(kmh), 384, 108)
        ctx.fillStyle = '#a0e6fa'
        ctx.font = 'bold 34px sans-serif'
        ctx.fillText('km/h', 546, 98)
        ctx.font = 'bold 48px sans-serif'
        ctx.fillText(gear, 205, 96)
        ctx.fillRect(16, 130, Math.min(kmh / 160, 1) * 736, 5)
        texture.needsUpdate = true
    }
}
