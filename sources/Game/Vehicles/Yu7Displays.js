import * as THREE from 'three/webgpu'
import { CockpitMap } from './CockpitMap.js'
import { yu7CabinParts } from './rigYu7.js'

// Measured on the original YU7 touchscreen glass (chassis +X forward).
// The thin inset leaves the rounded frame visible.
export const yu7MapFace = {
    center: [ .3015, -.307, -.002 ],
    width: .229, height: .143, tilt: -.306
}

export const yu7SpeedKmh = speed => Number.isFinite(speed) ? Math.round(Math.abs(speed) * 3.6) : 0

export function createYu7HorizonGeometry(chassis)
{
    const glass = chassis.getObjectByName(yu7CabinParts.windshield)
    if(!glass?.isMesh) return null
    chassis.updateWorldMatrix(true, true)
    const ray = new THREE.Raycaster()
    const forward = new THREE.Vector3(1, 0, 0).transformDirection(chassis.matrixWorld)
    const position = [], uv = [], indices = []
    const tip = new THREE.Vector3()
    const columns = 20
    for(let column = 0; column <= columns; column++)
    {
        const u = column / columns
        const z = THREE.MathUtils.lerp(-.467, .467, u)
        const endCurve = .009 * Math.pow(Math.abs(2 * u - 1), 3)
        for(let row = 0; row < 2; row++)
        {
            // The model has no authored HyperVision graphic. Attach our
            // dark projection to the actual lower glass, not to the camera.
            const y = (row === 0 ? -.320 : -.242) + endCurve
            tip.set(0, y, z)
            ray.set(chassis.localToWorld(tip), forward)
            const sample = ray.intersectObject(glass, false)[0]
            if(!sample) return null
            chassis.worldToLocal(tip.copy(sample.point))
            position.push(tip.x - .004, y, z)
            uv.push(u, row)
        }
        if(column > 0)
        {
            const i = (column - 1) * 2
            indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
        }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    return geometry
}

function display(chassis, geometry, width, height, name)
{
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.visible = false
    chassis.add(mesh)
    return { mesh, texture, ctx: canvas.getContext('2d') }
}

export class Yu7Displays
{
    constructor(chassis)
    {
        const { center, width, height, tilt } = yu7MapFace
        this.mapScreen = display(chassis, new THREE.PlaneGeometry(width, height), 640, 384, 'yu7CenterMap')
        this.mapScreen.mesh.position.set(...center)
        this.mapScreen.mesh.rotation.set(tilt, -Math.PI / 2, 0, 'YXZ')
        this.map = new CockpitMap(this.mapScreen)
        const band = createYu7HorizonGeometry(chassis)
        if(band) this.horizon = display(chassis, band, 1024, 112, 'yu7HyperVision')
    }

    set active(value)
    {
        this.mapScreen.mesh.visible = value
        if(this.horizon) this.horizon.mesh.visible = value
    }

    update(game, heading, speed)
    {
        this.active = true
        this.updateSpeed(speed)
        if(game.map && game.terrain && game.respawns && game.i18n)
            this.map.update(game, heading)
    }

    updateSpeed(speed)
    {
        if(!this.horizon) return
        const kmh = yu7SpeedKmh(speed)
        if(this.kmh === kmh) return
        this.kmh = kmh
        const { ctx, texture } = this.horizon
        ctx.fillStyle = '#090d14'
        ctx.fillRect(0, 0, 1024, 112)
        ctx.fillStyle = '#f4f8ff'
        ctx.font = 'bold 72px sans-serif'
        ctx.textAlign = 'right'
        ctx.fillText(String(kmh), 258, 74)
        ctx.fillStyle = '#c7d2e2'
        ctx.textAlign = 'left'
        ctx.font = 'bold 23px sans-serif'
        ctx.fillText('km/h', 268, 72)
        texture.needsUpdate = true
    }

    dispose()
    {
        this.map.image.onload = this.map.image.onerror = null
        for(const display of [ this.mapScreen, this.horizon ])
        {
            if(!display) continue
            const { mesh, texture } = display
            mesh.removeFromParent()
            mesh.geometry.dispose()
            mesh.material.dispose()
            texture.dispose()
        }
    }
}
