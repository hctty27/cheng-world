import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { billboarding, cameraPosition, color, Fn, instanceIndex, log, min, mix, modelViewMatrix, mul, normalWorld, positionGeometry, positionViewDirection, positionWorld, smoothstep, storage, texture, time, uv, vec2, vec3, vec4 } from 'three/tsl'
import { hash } from 'three/tsl'
import gsap from 'gsap'
import { Bubble } from './Bubble.js'
import { WhispersClient, cleanWhisper, whisperLimit } from '../Social/WhispersClient.js'
import { reconcileWhisperSlots } from '../Social/whisperSlots.js'
import { InputFlag } from '../InputFlag.js'

export class Whispers
{
    constructor()
    {
        this.game = Game.getInstance()

        this.count = Math.min(whisperLimit, Math.max(1, parseInt(import.meta.env.VITE_WHISPERS_COUNT) || whisperLimit))
        this.ownPending = new Set()
        this.client = this.game.engine.mount('whispers', ({ onDispose }) =>
        {
            const client = new WhispersClient(import.meta.env.VITE_WHISPERS_SERVER_URL, { development: import.meta.env.DEV })
            onDispose(() =>
            {
                client.dispose()
                document.documentElement.classList.remove('is-whispers-online')
            })
            return client
        })

        this.setSounds()
        this.setFlames()
        this.setData()
        this.setBubble()
        this.setMenu()
        this.setInputs()
        this.client.start()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setSounds()
    {
        this.sounds = {}
        
        this.sounds.ignite = this.game.audio.register({
            path: 'sounds/fire/ignite-1.mp3',
            autoplay: false,
            loop: false,
            volume: 0.4,
            antiSpam: 0.1
        })
        
        this.sounds.flicker = this.game.audio.register({
            path: 'sounds/fire/Cloth_Movement_Hung_Clothes_Blowing_in_Wind_ODY-1520-031.mp3',
            autoplay: true,
            loop: true,
            volume: 0.5,
            positions: new THREE.Vector3(),
            distanceFade: 10
        })
    }

    setFlames()
    {
        // Reveal buffer
        this.revealArray = new Float32Array(this.count)
        this.revealBuffer = new THREE.StorageInstancedBufferAttribute(this.revealArray, 1)
        this.revealBufferNeedsUpdate = true
        
        const revealAttribute = storage(this.revealBuffer, 'float', this.count).toAttribute()

        // Geometry
        const beamGeometry = new THREE.PlaneGeometry(1.5, 1.5 * 2, 1, 16)
        beamGeometry.rotateY(Math.PI * 0.25)
        
        // Material
        const beamMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, wireframe: false, depthWrite: false })
        beamMaterial.positionNode = Fn(() =>
        {
            const newPosition = positionGeometry.toVar()

            const random = hash(instanceIndex)
            const noiseStrength = uv().y.remapClamp(0.25, 1, 0, 1).mul(0.6)
            const noiseUv = vec2(random, uv().y.mul(0.5).sub(this.game.ticker.elapsedScaledUniform.mul(0.1)))
            const noise = texture(this.game.noises.perlin, noiseUv).r.sub(0.5).mul(noiseStrength)
            newPosition.x.addAssign(noise)

            return newPosition
        })()

        beamMaterial.outputNode = Fn(() =>
        {
            const baseUv = vec2(uv().x, uv().y.oneMinus())
            const mask = texture(this.game.resources.whisperFlameTexture,baseUv).r.sub(revealAttribute.oneMinus())
            const color = texture(this.game.materials.gradientTexture, vec2(0, mask))
            const alpha = smoothstep(0.05, 0.3, mask)

            return vec4(vec3(color.mul(2)), alpha.mul(revealAttribute))
        })()

        // Instanced mesh
        this.flames = new THREE.InstancedMesh(beamGeometry, beamMaterial, this.count)
        this.flames.renderOrder = 3
        this.flames.frustumCulled = false
        this.flames.visible = true
        this.flames.position.y = 0.25
        this.game.scene.children.splice(1, 0, this.flames)
    }

    setData()
    {
        this.data = {}
        this.data.needsUpdate = false
        this.data.items = []

        for(let i = 0; i < this.count; i++)
        {
            this.data.items.push({
                index: i,
                matrix: new THREE.Matrix4(),
                position: new THREE.Vector3(),
                available: true,
                needsUpdate: false
            })
        }

        this.client.events.on('snapshot', rows =>
        {
            this.updateWhispers(rows)
            for(const { id } of rows)
                if(this.ownPending.delete(id)) this.confirmWhisperApproval()
        })
    }

    confirmWhisperApproval()
    {
        this.game.achievements.setProgress('whisper', 1)
        this.sounds.ignite.play()
    }

    updateWhispers(rows)
    {
        const hideBubble = () =>
        {
            this.bubble.closest = null
            this.bubble.instance.pending = null
            this.bubble.instance.hide()
        }

        const release = item =>
        {
            item.revealTween?.kill()
            item.id = undefined
            item.message = ''
            item.countryCode = ''
            item.available = true
            this.revealArray[item.index] = 0
            this.revealBufferNeedsUpdate = true
            if(this.bubble.closest === item) hideBubble()
        }
        const assign = (item, { id, position, message, countryCode }, reveal) =>
        {
            item.id = id
            item.message = message
            item.countryCode = countryCode
            item.available = false
            item.position.set(...position)
            item.matrix.setPosition(item.position)
            item.needsUpdate = true
            if(this.bubble.closest === item) hideBubble()

            if(reveal)
            {
                const animation = { value: 0 }
                item.revealTween = gsap.to(animation, {
                    value: 1,
                    onUpdate: () =>
                    {
                        this.revealArray[item.index] = animation.value
                        this.revealBufferNeedsUpdate = true
                    }
                })
            }
        }
        reconcileWhisperSlots(this.data.items, rows, release, assign)
    }

    setBubble()
    {
        this.bubble = {}
        this.bubble.instance = new Bubble()
        this.bubble.closest = null
        this.bubble.minDistance = 3
    }

    setMenu()
    {
        this.menu = {}

        this.menu.instance = this.game.menu.items.get('whispers')
        this.menu.container = this.menu.instance.contentElement
        this.menu.inputGroup = this.menu.container.querySelector('.js-input-group')
        this.menu.input = this.menu.inputGroup.querySelector('.js-input')
        this.menu.previewMessage = this.menu.instance.previewElement.querySelector('.js-preview-message')
        this.menu.previewMessageText = this.menu.previewMessage.querySelector('.js-text')
        this.menu.previewMessageFlag = this.menu.previewMessage.querySelector('.js-flag')

        const submitButton = this.menu.inputGroup.querySelector('button[type="submit"]')
        const status = this.menu.container.querySelector('.js-whispers-status')
        let statusKey = null
        let readProblem = false
        const updateStatus = () =>
        {
            const key = statusKey ?? (readProblem ? 'whispers.readError' : null)
            status.hidden = !key
            status.textContent = key ? this.game.i18n.t(key) : ''
        }
        const updatePreview = () =>
        {
            this.menu.previewMessageText.textContent = this.menu.input.value || this.game.i18n.t('whispers.preview')
        }
        const updateGroup = () =>
        {
            const enabled = this.client.online && !this.client.busy && Boolean(cleanWhisper(this.menu.input.value))
            this.menu.inputGroup.classList.toggle('is-valide', enabled)
            this.menu.inputGroup.setAttribute('aria-busy', String(this.client.busy))
            submitButton.disabled = !enabled
            this.menu.input.readOnly = this.client.busy
            this.menu.previewMessageText.setAttribute('contenteditable', this.client.busy ? 'false' : 'true')
            document.documentElement.classList.toggle('is-whispers-online', this.client.online)
        }
        const submit = async () =>
        {
            if(submitButton.disabled || this.client.busy) return
            const message = cleanWhisper(this.menu.input.value)
            if(!message) return
            const { x, y, z } = this.game.player.position
            statusKey = 'whispers.sending'
            updateStatus()
            const result = await this.client.submit({ message,
                countryCode: this.menu.inputFlag.country?.code ?? '', position: [x, y, z] })

            if(result.status === 'pending' || result.status === 'approved')
            {
                if(this.menu.input.value.trim() === message) this.menu.input.value = ''
                updatePreview()
                if(result.status === 'pending')
                {
                    this.ownPending.add(result.id)
                    if(this.ownPending.size > whisperLimit) this.ownPending.delete(this.ownPending.values().next().value)
                }
                else this.confirmWhisperApproval()
            }
            const feedback = {
                pending: 'whispers.pending', approved: 'whispers.approved', position: 'whispers.position',
                offline: 'whispers.unavailable', unknown: 'whispers.unknown'
            }
            const rejected = {
                already_pending: 'whispers.alreadyPending', rate_limited: 'whispers.rateLimited',
                unavailable: 'whispers.unavailable'
            }
            statusKey = feedback[result.status] ?? rejected[result.code] ?? 'whispers.rejected'
            updateStatus()
            updateGroup()
        }

        this.game.i18n.events.on('change', () => { updatePreview(); updateStatus() })
        updatePreview()
        updateGroup()

        const syncInput = event =>
        {
            if(event.isComposing) return
            const message = cleanWhisper(this.menu.input.value, false)
            if(this.menu.input.value !== message) this.menu.input.value = message
            if(statusKey !== 'whispers.sending') statusKey = null
            updatePreview()
            updateStatus()
            updateGroup()
        }
        this.menu.input.addEventListener('input', syncInput)
        this.menu.input.addEventListener('compositionend', syncInput)

        const syncPreview = event =>
        {
            if(event.isComposing) return
            const message = cleanWhisper(this.menu.previewMessageText.textContent, false)
            if(this.menu.previewMessageText.textContent !== message) this.menu.previewMessageText.textContent = message
            this.menu.input.value = message
            if(statusKey !== 'whispers.sending') statusKey = null
            updateStatus()
            updateGroup()
        }
        this.menu.previewMessageText.addEventListener('paste', event =>
        {
            event.preventDefault()
            if(this.client.busy) return
            const addition = event.clipboardData?.getData('text/plain') ?? ''
            this.menu.previewMessageText.textContent = cleanWhisper(this.menu.input.value + addition, false)
            syncPreview(event)
        })
        this.menu.previewMessageText.addEventListener('drop', event => event.preventDefault())
        this.menu.previewMessageText.addEventListener('input', syncPreview)
        this.menu.previewMessageText.addEventListener('compositionend', syncPreview)
        this.menu.previewMessageText.addEventListener('focus', () =>
        {
            if(!this.menu.input.value) this.menu.previewMessageText.textContent = ''
        })
        this.menu.previewMessageText.addEventListener('blur', updatePreview)
        this.menu.previewMessageText.addEventListener('keydown', event =>
        {
            if(event.key === 'Enter' && !event.isComposing)
            {
                event.preventDefault()
                submit()
            }
        })

        this.menu.inputGroup.addEventListener('submit', event =>
        {
            event.preventDefault()
            submit()
        })

        // Keep unsent, rejected or unconfirmed drafts if a visitor closes and reopens the menu.
        this.menu.instance.events.on('closed', () =>
        {
            updatePreview()
            this.menu.inputFlag.close()
        })
        this.client.events.on('state', updateGroup)
        this.client.events.on('readError', () => { readProblem = true; updateStatus() })
        this.client.events.on('snapshot', () => { readProblem = false; updateStatus() })

        /**
         * Flag
         */
        this.menu.inputFlag = new InputFlag(this.menu.inputGroup.querySelector('.js-input-flag'), this.game.i18n)
        
        this.menu.inputFlag.events.on('change', (country) =>
        {
            if(country)
            {
                this.menu.previewMessageFlag.classList.add('is-visible')
                this.menu.previewMessageFlag.style.backgroundImage = `url(${country.imageUrl})`
            }
            else
            {
                
                this.menu.previewMessageFlag.classList.remove('is-visible')
            }
        })

        if(this.menu.inputFlag.country)
        {
            this.menu.previewMessageFlag.classList.add('is-visible')
            this.menu.previewMessageFlag.style.backgroundImage = `url(${this.menu.inputFlag.country.imageUrl})`
        }
    }

    setInputs()
    {
        this.game.inputs.addActions([
            { name: 'whisper', categories: [ 'wandering' ], keys: [ 'Keyboard.KeyT' ] },
        ])

        this.game.inputs.events.on('whisper', (action) =>
        {
            if(action.active)
                this.game.menu.open('whispers')
        })
    }

    update()
    {
        // Sort and update matrices
        let instanceMatrixNeedsUpdate = false

        for(const item of this.data.items)
        {
            item.oldRevealValue = this.revealArray[item.index]
            if(item.needsUpdate)
                instanceMatrixNeedsUpdate = true
        }

        if(instanceMatrixNeedsUpdate)
        {
            this.data.items.sort((a, b) => (a.position.x + a.position.z) - (b.position.x + b.position.z))
            let i = 0
            for(const item of this.data.items)
            {
                if(item.index !== i) item.needsUpdate = true
                item.index = i++
                this.revealArray[item.index] = item.oldRevealValue
            }
        }

        for(const item of this.data.items)
        {
            if(item.needsUpdate)
            {
                this.flames.setMatrixAt(item.index, item.matrix)
                item.needsUpdate = false
            }
        }

        if(instanceMatrixNeedsUpdate)
            this.flames.instanceMatrix.needsUpdate = true

        // Bubble
        let closestWhisper = null
        let closestDistance = Infinity
        for(const item of this.data.items)
        {
            if(!item.available)
            {
                const distance = this.game.player.position.distanceTo(item.position)

                if(distance < closestDistance)
                {
                    closestDistance = distance
                    closestWhisper = item
                }
            }
        }

        if(closestDistance < this.bubble.minDistance)
        {
            if(closestWhisper !== this.bubble.closest)
            {
                const position = closestWhisper.position.clone()
                position.y += 1.25

                let imageUrl = null

                if(closestWhisper.countryCode)
                {
                    const country = this.menu.inputFlag.countries.get(closestWhisper.countryCode)

                    if(country)
                        imageUrl = country.imageUrl
                }

                this.bubble.instance.tryShow(closestWhisper.message, position, imageUrl)
                this.bubble.closest = closestWhisper
            }
        }
        else if(this.bubble.closest)
        {
            this.bubble.closest = null
            this.bubble.instance.pending = null
            this.bubble.instance.hide()
        }

        if(this.revealBufferNeedsUpdate)
        {
            this.revealBuffer.needsUpdate = true
            this.revealBufferNeedsUpdate = false
        }

        // Sound
        if(closestWhisper)
            this.sounds.flicker.positions[0].copy(closestWhisper.position)
    }
}