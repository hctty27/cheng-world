import * as THREE from 'three/webgpu'
import { attribute, color, uniform, vec4 } from 'three/tsl'
import gsap from 'gsap'
import { alea } from 'seedrandom'
import { InteractivePoints } from '../InteractivePoints.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { createFirHull, createRiversideFir } from './RiversideFir.js'
import { createRiversideGift } from './RiversideGift.js'

// On the landing-side grass, a few metres off the lower wooden bridge.
const treePosition = [42.8, 0, 48.6]
const gifts = [
    // x, z, half-width, yaw, wrapping
    [41.2, 46.1, .52, -.32, '#63243e'],
    [43.4, 46.3, .39, .24, '#22594c'],
    [44.7, 48.0, .34, -.45, '#dcc5a0'],
    [41.1, 49.0, .29, .37, '#22594c']
]
const guideLights = [
    [34.5, 44.4],
    [37.0, 46.8],
    [39.6, 47.8]
]

export class RiversideChristmas
{
    constructor(game)
    {
        this.game = game
        this.scene = new THREE.Group()
        this.scene.name = 'riversideChristmas'
        this.scene.userData.preventPreRender = true
        this.glow = uniform(0.6)
        this.snowStart = 0
        this.snowUntil = 0

        this.pine = new MeshDefaultMaterial({ colorNode: attribute('needleTone', 'vec3'), side: THREE.DoubleSide })
        this.gold = new MeshDefaultMaterial({ colorNode: color('#efb75d') })
        this.base = new MeshDefaultMaterial({ colorNode: color('#553b35') })
        this.warmLight = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
        this.warmLight.outputNode = MeshDefaultMaterial.revealDiscardNodeBuilder(
            game, vec4(color('#ffd07b').mul(this.glow), 1)
        )

        this.setTree()
        this.setGifts()
        this.setGuideLights()
        this.setSnow()
        this.setGiftInteraction()
        game.scene.add(this.scene)

        const applyNight = inNight =>
        {
            this.night = inNight
            this.updateGlow()
        }
        game.dayCycles.events.on('night', applyNight)
        applyNight(game.dayCycles.intervalEvents.get('night').inInterval)
    }

    setTree()
    {
        const { geometry, tips } = createRiversideFir()
        const tree = new THREE.Mesh(geometry, this.pine)
        tree.name = 'riversideSpruce'
        tree.position.set(...treePosition)
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.24, .34, .58, 9), this.base)
        trunk.position.set(treePosition[0], .29, treePosition[2])
        this.scene.add(trunk, tree)
        this.decorateTree(tips)
        this.setNightGlints()

        this.treeObject = this.game.objects.add(null, {
            type: 'fixed',
            position: new THREE.Vector3(...treePosition),
            colliders: [{ shape: 'hull', parameters: [createFirHull()], category: 'object' }]
        })
    }

    decorateTree(tips)
    {
        const mark = new THREE.Object3D()
        const shape = new THREE.IcosahedronGeometry(1, 1)
        const decorate = (name, material, points, size, offset) =>
        {
            const mesh = new THREE.InstancedMesh(shape, material, points.length)
            mesh.name = name
            points.forEach(([x, y, z], i) =>
            {
                mark.position.set(treePosition[0] + x, y + offset, treePosition[2] + z)
                mark.scale.setScalar(size * (i % 5 === 0 ? 1.17 : 1))
                mark.updateMatrix()
                mesh.setMatrixAt(i, mark.matrix)
            })
            this.scene.add(mesh)
        }

        // Different hues and suspended pieces, not a row of flat yellow spots.
        const bulbs = tips.filter((_, i) => i % 7 !== 2)
        decorate('treeWarmString', this.warmLight, bulbs, .038, .015)
        const baubles = tips.filter(([x, y, z], i) => y < 4.52 && i % 5 === 1)
        const ruby = new MeshDefaultMaterial({ colorNode: color('#b32a51') })
        decorate('treeRubyBaubles', ruby, baubles, .105, -.075)
        const champagne = baubles.filter((_, i) => i % 2 === 0).map(([x,y,z]) => [x * .65 - z * .70, y + .09, z * .65 + x * .70])
        decorate('treeChampagneBaubles', this.gold, champagne, .088, -.055)

        const outline = new THREE.Shape()
        for(let i = 0; i < 10; i++)
        {
            const angle = Math.PI / 2 + i * Math.PI / 5
            const r = i % 2 ? .22 : .48
            const x = Math.cos(angle) * r
            const y = Math.sin(angle) * r
            if(i === 0) outline.moveTo(x, y)
            else outline.lineTo(x, y)
        }
        outline.closePath()
        const geometry = new THREE.ExtrudeGeometry(outline, {
            depth: .10, bevelThickness: .035, bevelSize: .035, bevelSegments: 1
        })
        const star = new THREE.Mesh(geometry, this.warmLight)
        star.position.set(treePosition[0], 5.76, treePosition[2])
        star.rotation.y = Math.PI / 3
        this.scene.add(star)
    }

    setNightGlints()
    {
        const count = this.game.quality.level === 0 ? 14 : 8
        const glints = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), this.warmLight, count)
        glints.position.set(...treePosition)
        glints.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        glints.frustumCulled = false
        glints.visible = false
        glints.userData.preventPreRender = true
        this.scene.add(glints)
        const light = new THREE.Object3D()
        this.game.ticker.events.on('tick', () =>
        {
            const p = this.game.player.position
            glints.visible = this.night && Math.hypot(p.x - treePosition[0], p.z - treePosition[2]) < 24
            if(!glints.visible) return

            const t = this.game.ticker.elapsed
            for(let i = 0; i < count; i++)
            {
                const angle = i * 2.39996 + t * (i % 2 ? .14 : -.12)
                const height = .65 + i / count * 3.7 + .15 * Math.sin(t * .8 + i)
                const radius = 2.32 - height * .26 + .17 * Math.cos(t * .55 + i * 2.2)
                light.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius)
                light.scale.setScalar(.024 + .010 * Math.sin(t * .75 + i * 1.8))
                light.updateMatrix()
                glints.setMatrixAt(i, light.matrix)
            }
            glints.instanceMatrix.needsUpdate = true
        }, 10)
    }

    setGifts()
    {
        const wrapping = new Map()
        this.gifts = gifts.map(([x, z, width, yaw, tint], index) =>
        {
            if(!wrapping.has(tint))
                wrapping.set(tint, new MeshDefaultMaterial({ colorNode: color(tint) }))

            const lining = wrapping.get('#ivory') ?? new MeshDefaultMaterial({ colorNode: color('#e8ca99') })
            wrapping.set('#ivory', lining)
            const { group: gift, hinge } = createRiversideGift(wrapping.get(tint), this.gold, lining, index === 0)
            gift.scale.setScalar(width)
            gift.position.set(x, width * .96 + .035, z)
            gift.rotation.y = yaw
            const extent = width * .975
            const visual = { model: gift, parent: this.scene, updateMaterials: false, castShadow: false, receiveShadow: false }
            // The same stationary box is both the world collider and the visual interaction.
            if(index === 0)
            {
                this.giftHinge = hinge
                this.mainGiftObject = this.game.objects.add(visual, {
                    type: 'fixed',
                    position: gift.position.clone(),
                    rotation: gift.quaternion.clone(),
                    colliders: [{ shape: 'cuboid', parameters: [extent, extent, extent], category: 'object' }]
                })
            }
            else
            {
                const object = this.game.objects.add(
                    visual,
                    {
                        type: 'dynamic',
                        position: gift.position.clone(),
                        rotation: gift.quaternion.clone(),
                        mass: .075,
                        friction: .60,
                        restitution: .17,
                        linearDamping: .38,
                        angularDamping: .7,
                        sleeping: true,
                        colliders: [{ shape: 'cuboid', parameters: [extent, extent, extent], category: 'object' }]
                    }
                )
                object.physical.body.enableCcd(true)
            }
            return gift
        })
    }

    setGuideLights()
    {
        const base = new THREE.CylinderGeometry(.18, .23, .32, 8)
        const glass = new THREE.CylinderGeometry(.106, .125, .155, 8)
        for(const [x, z] of guideLights)
        {
            const post = new THREE.Mesh(base, this.base)
            post.position.set(x, .16, z)
            const lamp = new THREE.Mesh(glass, this.warmLight)
            lamp.position.set(x, .388, z)
            this.scene.add(post, lamp)
        }
    }

    setSnow()
    {
        const rng = alea('riverside-gift-snow')
        this.flakes = Array.from({ length: 36 }, () =>
        {
            const angle = rng() * Math.PI * 2
            const radius = .65 + Math.sqrt(rng()) * 3
            return {
                x: Math.cos(angle) * radius,
                z: Math.sin(angle) * radius,
                y: 1.9 + 3.6 * rng(),
                delay: rng() * .45,
                fall: 1.0 + rng() * .45,
                size: .024 + rng() * .035,
                phase: rng() * Math.PI * 2
            }
        })
        this.snow = new THREE.InstancedMesh(
            new THREE.OctahedronGeometry(1),
            new THREE.MeshBasicNodeMaterial({ color: '#f7f3ff' }),
            this.flakes.length
        )
        this.snow.name = 'giftSnow'
        this.snow.position.set(...treePosition)
        this.snow.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.snow.visible = false
        this.snow.frustumCulled = false
        this.snow.userData.preventPreRender = true
        this.scene.add(this.snow)
        const flake = new THREE.Object3D()
        this.game.ticker.events.on('tick', () =>
        {
            if(!this.snow.visible) return
            const now = performance.now()
            if(now >= this.snowUntil)
            {
                this.snow.visible = false
                return
            }
            const age = (now - this.snowStart) / 1000
            const envelope = Math.min(1, age * 4, (this.snowUntil - now) / 520)
            for(let i = 0; i < this.flakes.length; i++)
            {
                const seed = this.flakes[i]
                const cycle = 2.1 + seed.delay
                const t = (age + seed.delay * 4) % cycle
                const y = seed.y - t * seed.fall
                const fade = THREE.MathUtils.smoothstep(t, 0, .28) *
                    (1 - THREE.MathUtils.smoothstep(t, cycle - .38, cycle)) *
                    THREE.MathUtils.smoothstep(y, .18, .65)
                flake.position.set(seed.x + .3 * t + .28 * Math.sin(t * 1.9 + seed.phase), y, seed.z + .26 * Math.cos(t + seed.phase))
                flake.rotation.set(t, seed.phase, t * .65)
                flake.scale.setScalar(seed.size * fade * envelope)
                flake.updateMatrix()
                this.snow.setMatrixAt(i, flake.matrix)
            }
            this.snow.instanceMatrix.needsUpdate = true
        }, 10)
    }

    playSnow()
    {
        const now = performance.now()
        if(!this.snow.visible) this.snowStart = now
        this.snowUntil = now + 3000
        this.snow.visible = true
    }

    updateGlow()
    {
        gsap.to(this.glow, { value: this.night ? 2.15 : .70, duration: .6, ease: 'sine.inOut', overwrite: true })
    }

    setGiftInteraction()
    {
        const { inputs, interactivePoints, i18n } = this.game
        const p = new THREE.Vector3(41.2, 1.20, 45.22)
        this.point = interactivePoints.create(
            p,
            () => i18n.t('christmas.openGift'),
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () => this.openGift(p),
            () => inputs.interactiveButtons.addItems(['interact']),
            () => inputs.interactiveButtons.removeItems(['interact']),
            () => inputs.interactiveButtons.removeItems(['interact'])
        )
    }

    openGift(position)
    {
        const { player, inputs, physicalVehicle } = this.game
        if(!inputs.filters.has('wandering')) return
        if(Math.hypot(player.position.x - position.x, player.position.z - position.z) >= 2.5) return
        if(Math.abs(physicalVehicle.xzSpeed) > 1.35) return
        const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        if(!reduce) this.playSnow()

        // An additional tap extends the single effect and the current lid action.
        this.giftTimeline?.kill()
        this.giftTimeline = gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(this.giftHinge.rotation, { x: -1.2, duration: reduce ? .08 : .26, ease: 'power2.out' }, 0)
            .to(this.glow, { value: this.night ? 3.15 : 1.65, duration: .32, ease: 'sine.out' }, 0)
            .to(this.giftHinge.rotation, { x: 0, duration: reduce ? .08 : .46, ease: 'power2.inOut' }, .85)
            .call(() => this.updateGlow(), [], .90)
    }
}
