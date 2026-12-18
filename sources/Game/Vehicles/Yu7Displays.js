import * as THREE from 'three/webgpu'
import { CockpitMap } from './CockpitMap.js'

// Measured on the original YU7 touchscreen glass (chassis +X forward).
// The thin inset leaves the rounded frame visible.
export const yu7MapFace = {
    center: [ .3015, -.307, -.002 ],
    width: .229, height: .143, tilt: -.306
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
    }

    set active(value)
    {
        this.mapScreen.mesh.visible = value
    }

    update(game, heading)
    {
        this.active = true
        if(game.map && game.terrain && game.respawns && game.i18n)
            this.map.update(game, heading)
    }

    dispose()
    {
        this.map.image.onload = this.map.image.onerror = null
        const { mesh, texture } = this.mapScreen
        mesh.removeFromParent()
        mesh.geometry.dispose()
        mesh.material.dispose()
        texture.dispose()
    }
}
