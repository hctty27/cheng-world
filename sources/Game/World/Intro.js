import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { atan, float, Fn, PI, PI2, positionGeometry, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import gsap from 'gsap'
import { Inputs } from '../Inputs/Inputs.js'

export class Intro
{
    constructor()
    {
        this.game = Game.getInstance()

        const respawn = this.game.respawns.getDefault()
        this.center = respawn.position.clone()
        this.ground = this.game.environment.groundHeight(this.center)

        this.setCircle()
        this.setLabel()

        this.update = this.update.bind(this)
        this.game.ticker.events.on('tick', this.update, 8)
    }

    setLabel()
    {
        this.label = new THREE.Group()
        this.label.position.copy(this.center)
        this.label.rotation.reorder('YXZ')
        
        if(this.game.quality.level === 0)
        {
            this.label.position.x += 3.5
            this.label.position.z -= 1
            this.label.position.y = this.ground + 3.3
            
            this.label.rotation.y = 0.4
        }
        else
        {
            this.label.position.x += 2.3
            this.label.position.z -= 1.8
            this.label.position.y = this.ground + 3.3

            this.label.rotation.y = 0.4
            this.label.rotation.x = -0.4
        }
        
        this.label.scale.setScalar(0.01)
        this.game.scene.add(this.label)
    }

    setCircle()
    {
        this.circle = {}
        
        const radius = 3.5
        const thickness = 0.04
        this.circle.progress = 0
        this.circle.smoothedProgress = uniform(0)

        // Geometry
        const geometry = new THREE.RingGeometry(radius - thickness, radius, 128, 1)

        // Material
        const material = new THREE.MeshBasicNodeMaterial()
        material.outputNode = Fn(() =>
        {
            const angle = atan(positionGeometry.y, positionGeometry.x)
            const angleProgress = angle.div(PI2).add(0.5).oneMinus()

            this.circle.smoothedProgress.lessThan(angleProgress).discard()

            return vec4(this.game.reveal.color.mul(this.game.reveal.intensity), 1)
        })()

        // Mesh
        const mesh = new THREE.Mesh(geometry, material)
        
        mesh.position.copy(this.center)
        mesh.position.y = this.ground + 0.001
        mesh.rotation.x = - Math.PI * 0.5
        mesh.rotation.z = Math.PI * 0.5
        
        this.game.scene.add(mesh)

        this.circle.mesh = mesh

        // Hide
        this.circle.hide = (callback = null) =>
        {
            const dummy = { scale: 1 }
            const speedMultiplier = this.game.debug.active ? 4 : 1
            gsap.to(
                dummy,
                {
                    scale: 0,
                    duration: 1.5 / speedMultiplier,
                    // ease: 'back.in(1.7)',
                    ease: 'power4.in',
                    overwrite: true,
                    onUpdate: () =>
                    {
                        mesh.scale.setScalar(dummy.scale)
                    },
                    onComplete: () =>
                    {
                        if(typeof callback === 'function')
                            callback()

                        mesh.removeFromParent()
                    }
                }
            )
        }
    }

    setText()
    {
        this.text = {}

        // Geometry
        const scale = 1.3
        const geometry = new THREE.PlaneGeometry(2 * scale, 1 * scale)

        // Use the original art for English and reuse its arrow and controller icons for Chinese.
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 256
        const context = canvas.getContext('2d')
        const label = new THREE.CanvasTexture(canvas)
        label.flipY = false
        this.text.texture = label
        this.text.updateTexture = () =>
        {
            const inputs = this.game.inputs
            const gamepad = inputs.mode === Inputs.MODE_GAMEPAD
            let name = 'mouseKeyboard'
            if(gamepad)
                name = inputs.gamepad.type === 'xbox' ? 'gamepadXbox' : 'gamepadPlaystation'
            else if(inputs.mode === Inputs.MODE_TOUCH)
                name = 'touch'

            const image = new Image()
            this.text.image = image
            image.onload = image.onerror = () =>
            {
                if(this.text.image !== image)
                    return

                context.fillStyle = '#000'
                context.fillRect(0, 0, 512, 256)
                const i18n = this.game.i18n
                if(i18n.language === 'en' && image.naturalWidth)
                    context.drawImage(image, 0, 0, 512, 256)
                else
                {
                    if(image.naturalWidth)
                    {
                        context.drawImage(image, 0, 62, 80, 66, 0, 124, 160, 132)
                        if(gamepad)
                            context.drawImage(image, 190, 0, 66, 60, 380, 0, 132, 120)
                    }

                    context.font = '700 88px sans-serif'
                    context.textAlign = 'center'
                    context.textBaseline = 'middle'
                    context.fillStyle = '#fff'
                    const action = i18n.t(gamepad ? 'intro.press' : 'intro.' + name)
                    context.fillText(action, gamepad ? 278 : 330, 64, gamepad ? 185 : 310)
                    context.fillText(i18n.t('intro.start'), 330, 184, 310)
                }
                label.needsUpdate = true
                mesh.visible = true
            }
            image.src = `intro/${name}Label.png`
        }

        // Material
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true
        })

        this.game.inputs.gamepad.events.on('typeChange', this.text.updateTexture)
        this.game.inputs.events.on('modeChange', this.text.updateTexture)

        const mesh = new THREE.Mesh(geometry, material)
        mesh.visible = false

        this.label.add(mesh)

        material.outputNode = Fn(() =>
        {
            texture(label, vec2(uv().x, uv().y.oneMinus())).r.lessThan(0.5).discard()
            return vec4(1)
        })()
        this.text.mesh = mesh
        this.game.i18n.events.on('change', this.text.updateTexture)
        this.text.updateTexture()
    }

    setSoundButton()
    {
        this.soundButton = {}

        // Texture
        const texture = this.game.resources.soundTexture
        
        if(this.game.audio.mute.active)
            texture.offset.x = 0.5

        // Geometry
        const scale = 0.5
        const geometry = new THREE.PlaneGeometry(50 / 38 * scale, 1 * scale)

        // Material
        const intensity = uniform(1)
        const material = new THREE.MeshBasicNodeMaterial({
            alphaTest: 0.5,
            alphaMap: texture,
            transparent: true,
            outputNode: vec4(vec3(1).mul(intensity), 1)
        })

        // Mesh
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.x = 0.38
        mesh.position.y = - 1
        this.label.add(mesh)

        // Intersect
        const position = this.label.position.clone()
        position.x += 0.38
        position.y += - 1

        this.soundButton.intersect = this.game.rayCursor.addIntersect({
            active: true,
            shape: new THREE.Sphere(position, 0.5),
            onClick: () =>
            {
                this.game.audio.mute.toggle()
            },
            onEnter: () =>
            {
                gsap.to(intensity, { value: 1.5, duration: 0.3, overwrite: true })
            },
            onLeave: () =>
            {
                gsap.to(intensity, { value: 1, duration: 0.3, overwrite: true })
            }
        })

        this.game.audio.events.on('muteChange', (active) =>
        {
            texture.offset.x = active ? 0.5 : 0
        })

        this.soundButton.mesh = mesh
    }

    showLabel()
    {
        const dummy = { scale: 0 }
        const speedMultiplier = this.game.debug.active ? 4 : 1
        gsap.to(
            dummy,
            {
                scale: 1,
                duration: 2 / speedMultiplier,
                delay: 1 / speedMultiplier,
                ease: 'elastic.out(0.5)',
                overwrite: true,
                onUpdate: () =>
                {
                    this.label.scale.setScalar(dummy.scale)
                }
            }
        )
    }

    hideLabel()
    {
        const speedMultiplier = this.game.debug.active ? 4 : 1
        const dummy = { scale: 1 }
        gsap.to(
            dummy,
            {
                scale: 0,
                duration: 0.3 / speedMultiplier,
                ease: 'power2.in',
                overwrite: true,
                onUpdate: () =>
                {
                    this.label.scale.setScalar(dummy.scale)
                },
                onComplete: () =>
                {
                    this.text.mesh.removeFromParent()
                    this.soundButton.mesh.removeFromParent()
                    this.game.rayCursor.removeIntersect(this.soundButton.intersect)
                }
            }
        )
    }

    updateProgress(progress)
    {
        this.circle.progress = progress
    }

    update()
    {
        this.circle.smoothedProgress.value += (this.circle.progress - this.circle.smoothedProgress.value) * this.game.ticker.delta * 10
    }

    destroy()
    {
        this.label.removeFromParent()

        // Geometries
        this.circle.mesh.geometry.dispose()
        this.soundButton.mesh.geometry.dispose()
        this.text.mesh.geometry.dispose()

        // Materials
        this.circle.mesh.material.dispose()
        this.soundButton.mesh.material.dispose()
        this.text.mesh.material.dispose()

        // Textures
        this.game.resources.soundTexture.dispose()

        this.text.image = null
        this.text.texture.dispose()
        this.game.i18n.events.off('change', this.text.updateTexture)

        // Events
        this.game.ticker.events.off('tick', this.update)
        this.game.inputs.gamepad.events.off('typeChange', this.text.updateTexture)
        this.game.inputs.events.off('modeChange', this.text.updateTexture)
    }
}