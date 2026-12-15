import * as THREE from 'three/webgpu'

// The cockpit asset is in metres, facing -Z. The exterior uses 0.653 world units per metre.
const axis = new THREE.Vector3(0, 0.4, 0.917).normalize()

export class Cockpit
{
    constructor(model)
    {
        this.wheel = model.getObjectByName('steeringWheel')
        if(!this.wheel)
            throw new Error('Missing steering wheel')

        model.traverse(child =>
        {
            if(!child.isMesh)
                return
            const map = child.material.map
            child.material = new THREE.MeshBasicMaterial({
                map, color: map ? 0xffffff : 0x1b1c23, side: THREE.DoubleSide
            })
        })
        this.root = new THREE.Group()
        this.root.scale.setScalar(0.653)
        this.root.add(model)
        model.position.set(0.398, -1.165, 0.005)

        // Cover the low-resolution baked screens with readable instruments.
        this.cluster = this.screen(model, 768, 144, 0.348, 0.069)
        this.cluster.mesh.position.set(-0.398, 0.922, -0.617)
        this.cluster.mesh.rotation.x = -0.25
        this.console = this.screen(model, 640, 384, 0.374, 0.233)
        this.console.mesh.position.set(0, 0.906, -0.563)
        this.console.mesh.rotation.set(-0.137, -0.07, 0)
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

    compass(heading)
    {
        const degrees = (360 - Math.round(heading * 180 / Math.PI)) % 360
        if(this.degrees === degrees) return
        this.degrees = degrees
        const { ctx, texture } = this.console
        const gradient = ctx.createLinearGradient(0, 0, 640, 384)
        gradient.addColorStop(0, '#101827')
        gradient.addColorStop(1, '#22435b')
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, 640, 384)
        ctx.lineWidth = 16
        ctx.strokeStyle = '#0c1119'
        ctx.strokeRect(0, 0, 640, 384)
        ctx.fillStyle = '#a9f1ff'
        ctx.font = 'bold 29px sans-serif'
        ctx.fillText('SU7 Pro', 44, 68)
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 90px sans-serif'
        ctx.fillText(degrees + '°', 72, 224)
        ctx.font = '26px sans-serif'
        ctx.fillStyle = '#a8c8dd'
        ctx.fillText('CHENG WORLD', 105, 332)

        ctx.save()
        ctx.translate(467, 197)
        for(let i = 0; i < 48; i++)
        {
            ctx.fillStyle = i % 12 ? '#7597af' : '#ffffff'
            ctx.fillRect(-2, -133, 4, i % 12 ? 9 : 18)
            ctx.rotate(Math.PI / 24)
        }
        ctx.textAlign = 'center'
        ctx.fillStyle = '#ffffff'
        ctx.fillText('N', 0, -81)
        ctx.rotate(degrees * Math.PI / 180)
        ctx.beginPath()
        ctx.moveTo(0, -64)
        ctx.lineTo(42, 56)
        ctx.lineTo(0, 33)
        ctx.lineTo(-42, 56)
        ctx.fillStyle = '#82efff'
        ctx.fill()
        ctx.restore()
        texture.needsUpdate = true
    }

    update(camera, heading, steering, speed)
    {
        this.root.position.copy(camera.position)
        this.root.rotation.y = heading
        this.wheel.quaternion.setFromAxisAngle(axis, steering * 2.1)

        this.compass(heading)
        const kmh = Math.round(speed * 3.6)
        if(this.kmh === kmh)
            return
        this.kmh = kmh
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
        ctx.fillText('SU7', 200, 98)
        ctx.fillRect(16, 130, Math.min(kmh / 160, 1) * 736, 5)
        texture.needsUpdate = true
    }
}
