import * as THREE from 'three/webgpu'
import { instantiateVehicleWheel } from './vehicleWheel.js'

export class VehiclePreview
{
    constructor(canvas)
    {
        this.canvas = canvas
        this.scene = new THREE.Scene()
        this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40)
        this.turntable = new THREE.Group()
        this.scene.add(this.turntable, new THREE.HemisphereLight(0xfffaff, 0xdccbe9, 1.9))
        const key = new THREE.DirectionalLight(0xfff3dc, 2.4)
        key.position.set(4, 6, 2)
        const rim = new THREE.DirectionalLight(0xc3dcff, 3.2)
        rim.position.set(-3, 3, -5)
        this.scene.add(key, rim)
        this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

        canvas.addEventListener('pointerdown', event =>
        {
            canvas.setPointerCapture(event.pointerId)
            this.lastX = event.clientX
            this.dragging = true
        })
        canvas.addEventListener('pointermove', event =>
        {
            if(canvas.hasPointerCapture(event.pointerId))
            {
                this.turntable.rotation.y += (event.clientX - this.lastX) * 0.014
                this.lastX = event.clientX
            }
        })
        canvas.addEventListener('lostpointercapture', () => this.dragging = false)

        // A soft contact shadow rotates with the car, without a shadow pass.
        const shadow = document.createElement('canvas')
        shadow.width = shadow.height = 128
        const context = shadow.getContext('2d')
        const gradient = context.createRadialGradient(64, 64, 10, 64, 64, 64)
        gradient.addColorStop(0, '#100b19ee')
        gradient.addColorStop(0.65, '#100b19aa')
        gradient.addColorStop(1, '#100b1900')
        context.fillStyle = gradient
        context.fillRect(0, 0, 128, 128)
        this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 2.6),
            new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadow), transparent: true, depthWrite: false }))
        this.shadow.rotation.x = -Math.PI / 2
    }

    async init()
    {
        this.renderer = new THREE.WebGPURenderer({ canvas: this.canvas, forceWebGL: true, antialias: true, alpha: true })
        this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
        this.renderer.setClearColor(0, 0)
        await this.renderer.init()
    }

    studioReflection()
    {
        if(this.studio) return this.studio
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 256
        const context = canvas.getContext('2d')
        const ambient = context.createLinearGradient(0, 0, 0, 256)
        ambient.addColorStop(0, '#a7aab0')
        ambient.addColorStop(0.35, '#797d84')
        ambient.addColorStop(0.63, '#3c4048')
        ambient.addColorStop(1, '#24262c')
        context.fillStyle = ambient
        context.fillRect(0, 0, 512, 256)
        for(const x of [100, 360])
        {
            const panel = context.createRadialGradient(x, 70, 13, x, 70, 91)
            panel.addColorStop(0, '#ffffff')
            panel.addColorStop(0.40, '#f8faffc0')
            panel.addColorStop(1, '#ffffff00')
            context.fillStyle = panel
            context.fillRect(x - 91, 0, 182, 162)
        }
        this.studio = new THREE.CanvasTexture(canvas)
        this.studio.mapping = THREE.EquirectangularReflectionMapping
        this.studio.colorSpace = THREE.SRGBColorSpace
        return this.studio
    }

    dispose()
    {
        this.stop()
        this.studio?.dispose()
        this.renderer?.dispose()
    }

    show(template, fit, useStudio = false)
    {
        this.stop()
        this.scene.environment = useStudio ? this.studioReflection() : null
        this.scene.environmentIntensity = useStudio ? 1.30 : 1
        const car = template.clone()
        const chassis = car.children.find(node => node.name.startsWith('chassis'))
        const wheel = car.children.find(node => node.name.startsWith('wheelContainer'))
        chassis.position.set(0, 0, 0)
        chassis.traverse(node =>
        {
            if(/^(blinker|stopLights|backLights)/.test(node.name))
                node.visible = false
        })
        for(let index = 0; index < 4; index++)
        {
            const { container } = instantiateVehicleWheel(wheel, index)
            container.position.set(index < 2 ? fit.x : -fit.x, fit.wheelY, index % 2 ? -fit.z : fit.z)
            chassis.add(container)
        }

        const bounds = new THREE.Box3().setFromObject(chassis)
        chassis.position.sub(bounds.getCenter(new THREE.Vector3()))
        this.shadow.position.y = fit.wheelY - fit.radius + chassis.position.y
        this.turntable.add(chassis, this.shadow)
        this.turntable.rotation.y = -0.64
        this.canvas.hidden = false
        let previous = performance.now()
        let width, height, lastAngle
        const draw = now =>
        {
            const w = this.canvas.clientWidth
            const h = this.canvas.clientHeight
            const resized = w !== width || h !== height
            if(w && h && resized)
            {
                width = w
                height = h
                this.renderer.setSize(w, h, false)
                this.camera.aspect = w / h
                this.camera.position.set(0, 0.33, 1).multiplyScalar(Math.max(6.2, 8.7 / this.camera.aspect))
                this.camera.lookAt(0, 0, 0)
                this.camera.updateProjectionMatrix()
            }
            if(!this.dragging && !this.reducedMotion.matches)
                this.turntable.rotation.y += Math.min(now - previous, 64) * 0.00026
            previous = now
            if(resized || lastAngle !== this.turntable.rotation.y)
            {
                lastAngle = this.turntable.rotation.y
                this.renderer.render(this.scene, this.camera)
            }
            this.frame = requestAnimationFrame(draw)
        }
        draw(previous)
    }

    stop()
    {
        cancelAnimationFrame(this.frame)
        this.turntable.clear()
        this.canvas.hidden = true
        this.dragging = false
    }
}
