import * as THREE from 'three/webgpu'
import { CockpitMap } from './CockpitMap.js'
import { UltraMirrors } from './UltraMirrors.js'
import { UltraDriverHands } from './UltraDriverHands.js'
import { mountUltraDisplay } from './ultraDisplayMount.js'
import { createUltraAmbientTrim, ultraAmbientStrength } from './UltraAmbientTrim.js'

import { splitUltraSteeringGeometry, ultraSteeringAxis, ultraSteeringCenter } from './UltraSteering.js'

// Screen dimensions and locations are in the rig's body coordinates (+X forward).
// The interactive planes sit slightly ahead of the baked display faces,
// so the raster depth buffer cannot hide text while the steering wheel still can.
export const ultraScreens = {
    map: mountUltraDisplay({ center: [ .3569, -.3505, .0019 ], width: .2368, height: .1561, tilt: -.260, inset: .002, clearance: .0095 }),
    speed: { center: [ 0.40329, -0.33288, -0.2567 ], width: 0.128, height: 0.028, tilt: -0.290 }
}

export function ultraWheelAngle(previous, steer, dt)
{
    const target = THREE.MathUtils.clamp((Number.isFinite(steer) ? steer : 0) * 4.4, -2.7, 2.7)
    return THREE.MathUtils.damp(previous, target, 13, THREE.MathUtils.clamp(dt, 0, 0.1))
}

export function ultraSpeedKmh(speed)
{
    return Number.isFinite(speed) ? Math.round(Math.abs(speed) * 3.6) : 0
}

export class UltraCockpit
{
    constructor(chassis, steeringWheel)
    {
        this.chassis = chassis
        this.wheel = steeringWheel
        this.wheelParent = steeringWheel?.parent
        this.pivot = new THREE.Group()
        this.pivot.name = 'ultraSteeringPivot'
        this.pivot.position.set(...ultraSteeringCenter)
        chassis.add(this.pivot)
        if(steeringWheel)
        {
            const split = splitUltraSteeringGeometry(chassis, steeringWheel)
            if(split)
            {
                this.originalWheel = steeringWheel.geometry
                this.fixedColumn = steeringWheel.clone(false)
                this.fixedColumn.name = 'ultraFixedSteeringColumn'
                this.fixedColumn.geometry = split.stationary
                this.wheelParent.add(this.fixedColumn)
                steeringWheel.geometry = split.moving
            }
            this.pivot.attach(steeringWheel)
            this.hands = new UltraDriverHands(chassis)
        }

        this.wheelAngle = 0
        this.mapScreen = this.screen(640, 384, ultraScreens.map, 'ultraCenterMap')
        this.cluster = this.screen(480, 144, ultraScreens.speed, 'ultraSpeedometer')
        this.map = new CockpitMap(this.mapScreen)
        this.mirrors = new UltraMirrors(chassis)
        this.ambientTrim = createUltraAmbientTrim(chassis)
    }

    screen(width, height, spec, name)
    {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(spec.width, spec.height),
            new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
        )
        mesh.name = name
        mesh.position.set(...spec.center)
        mesh.rotation.set(spec.tilt, -Math.PI / 2, 0, 'YXZ')
        mesh.visible = false
        this.chassis.add(mesh)
        return { mesh, texture, ctx: canvas.getContext('2d') }
    }

    set active(active)
    {
        this.mirrors.active = active
        if(!active && this.hands) this.hands.visible = false
        this.mapScreen.mesh.visible = active
        this.cluster.mesh.visible = active
        if(!active && this.ambientTrim) this.ambientTrim.visible = false
        if(!active && this.wheelAngle)
        {
            this.wheelAngle = 0
            this.pivot.quaternion.identity()
        }
    }

    update(game, heading, steering, speed, showHands = true)
    {
        this.active = true
        this.wheelAngle = ultraWheelAngle(this.wheelAngle, steering, game.ticker.deltaScaled ?? game.ticker.delta ?? 0)
        this.pivot.quaternion.setFromAxisAngle(ultraSteeringAxis, this.wheelAngle)
        if(this.hands)
        {
            this.hands.visible = showHands
            if(showHands) this.hands.update(this.wheelAngle)
        }
        this.updateSpeed(speed)
        if(this.ambientTrim)
        {
            const strength = ultraAmbientStrength(game.dayCycles?.progress)
            this.ambientTrim.material.opacity = strength * .68
            this.ambientTrim.visible = strength > .001
        }
        if(game.map && game.terrain && game.respawns && game.i18n)
            this.map.update(game, heading)
    }

    updateSpeed(speed)
    {
        const kmh = ultraSpeedKmh(speed)
        if(this.kmh === kmh) return
        this.kmh = kmh
        const { ctx, texture } = this.cluster
        ctx.fillStyle = '#07101a'
        ctx.fillRect(0, 0, 480, 144)
        ctx.fillStyle = '#7de7fa'
        ctx.fillRect(0, 138, Math.min(kmh / 160, 1) * 480, 6)
        ctx.textAlign = 'center'
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 108px sans-serif'
        ctx.fillText(String(kmh), 215, 110)
        ctx.fillStyle = '#a0e6fa'
        ctx.font = 'bold 30px sans-serif'
        ctx.fillText('km/h', 390, 108)
        texture.needsUpdate = true
    }

    dispose()
    {
        this.active = false
        this.mirrors.dispose()
        this.hands?.dispose()
        if(this.ambientTrim)
        {
            this.ambientTrim.removeFromParent()
            this.ambientTrim.geometry.dispose()
            this.ambientTrim.material.dispose()
        }
        if(this.fixedColumn)
        {
            this.fixedColumn.removeFromParent()
            this.fixedColumn.geometry.dispose()
            this.wheel.geometry.dispose()
            this.wheel.geometry = this.originalWheel
        }
        this.wheelParent?.attach(this.wheel)
        this.pivot.removeFromParent()
        for(const { mesh, texture } of [ this.mapScreen, this.cluster ])
        {
            mesh.removeFromParent()
            texture.dispose()
            mesh.material.dispose()
            mesh.geometry.dispose()
        }
    }
}
