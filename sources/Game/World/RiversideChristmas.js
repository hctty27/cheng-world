import * as THREE from 'three/webgpu'
import { attribute, color, uniform, vec4 } from 'three/tsl'
import gsap from 'gsap'
import { alea } from 'seedrandom'
import { InteractivePoints } from '../InteractivePoints.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { createFirHull, createRiversideFir } from './RiversideFir.js'
import { createRiversideGift } from './RiversideGift.js'

// Set back toward the river, with a clear gap between the fir and the interactive present.
const treePosition = [43.3, 0, 50.15]
const mainGiftPosition = [40.25, 49.5]
const giftInteractionRadius = 3.8
const gifts = [
    // x, z, half-width, yaw, wrapping, lift
    [...mainGiftPosition, .52, 0, '#63243e'],
    [43.4, 46.3, .39, .24, '#22594c'],
    [44.7, 48.0, .38, -.45, '#dcc5a0'],
    [44.74, 47.98, .25, -.38, '#8f3249', .38 * 1.95],
    [41.1, 49.0, .29, .37, '#22594c']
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
        this.addGarland()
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

        // A few needle-tip lights sit behind the curved main strand.
        const bulbs = tips.filter((_, i) => i % 3 === 1)
        decorate('treeWarmString', this.warmLight, bulbs, .028, .015)
        const ornaments = tips.filter(([x, y, z], i) => y < 4.65 && i % 4 === 1)
            .map(([x,y,z]) => [x * 1.006, y - .095, z * 1.006])
        const ruby = new MeshDefaultMaterial({ colorNode: color('#ad2545') })
        const pearl = new MeshDefaultMaterial({ colorNode: color('#f2dbb9') })
        decorate('treeRubyBaubles', ruby, ornaments.filter((_, i) => i % 3 === 0), .091, 0)
        decorate('treeChampagneBaubles', this.gold, ornaments.filter((_, i) => i % 3 === 1), .080, 0)
        decorate('treeIvoryBaubles', pearl, ornaments.filter((_, i) => i % 3 === 2), .069, 0)
        // Small caps make the ornaments look hung, not stuck to the needles.
        decorate('treeOrnamentCaps', this.gold, ornaments, .023, .078)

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

    addGarland()
    {
        const points = Array.from({ length: 121 }, (_, i) =>
        {
            const t = i / 120
            const angle = t * Math.PI * 8.6 + .42
            const radius = .28 + 1.60 * (1 - t) ** .77 + .065 * Math.cos(angle * 3)
            const y = .81 + 4.11 * t - .08 * Math.sin(angle * 2) * (1 - t)
            return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
        })
        const curve = new THREE.CatmullRomCurve3(points)
        const ribbon = new THREE.Mesh(new THREE.TubeGeometry(curve, 144, .022, 5, false), this.gold)
        ribbon.position.set(...treePosition)
        ribbon.name = 'treeGoldGarland'
        this.scene.add(ribbon)

        const count = 55
        const lights = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), this.warmLight, count)
        lights.position.set(...treePosition)
        lights.name = 'treeGarlandLights'
        const mark = new THREE.Object3D()
        for(let i = 0; i < count; i++)
        {
            curve.getPointAt((i + .5) / count, mark.position)
            mark.position.x *= 1.012
            mark.position.z *= 1.012
            mark.position.y -= .023
            mark.scale.setScalar(i % 6 === 0 ? .047 : .032)
            mark.updateMatrix()
            lights.setMatrixAt(i, mark.matrix)
        }
        this.scene.add(lights)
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
        this.gifts = gifts.map(([x, z, width, yaw, tint, lift = 0], index) =>
        {
            if(!wrapping.has(tint))
                wrapping.set(tint, new MeshDefaultMaterial({ colorNode: color(tint) }))

            const lining = wrapping.get('#ivory') ?? new MeshDefaultMaterial({ colorNode: color('#e8ca99') })
            wrapping.set('#ivory', lining)
            const { group: gift, hinge, surprise } = createRiversideGift(wrapping.get(tint), this.gold, lining, index === 0)
            gift.scale.setScalar(width)
            gift.position.set(x, width * .96 + .035 + lift, z)
            // The lid hinges on local -Z. Point that edge away from the fir.
            gift.rotation.y = index === 0 ? Math.atan2(treePosition[0] - x, treePosition[2] - z) : yaw
            const extent = width * .975
            const visual = { model: gift, parent: this.scene, updateMaterials: false, castShadow: false, receiveShadow: false }
            // The same stationary box is both the world collider and the visual interaction.
            if(index === 0)
            {
                this.giftHinge = hinge
                this.giftSurprise = surprise
                this.giftSurpriseLight = surprise.getObjectByName('giftKeepsakeGlow').material
                this.mainGiftObject = this.game.objects.add(visual, {
                    type: 'fixed',
                    position: gift.position.clone(),
                    rotation: gift.quaternion.clone(),
                    colliders: [{
                        shape: 'cuboid',
                        parameters: [width * .92, width * .94, width * .92],
                        position: { x: 0, y: -width * .025, z: 0 },
                        category: 'object'
                    }]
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

    setSnow()
    {
        const rng = alea('riverside-gift-snow')
        const high = this.game.quality.level === 0
        const roofCount = high ? 24 : 17
        this.flakes = Array.from({ length: high ? 78 : 58 }, (_, i) =>
        {
            const roof = i < roofCount
            const angle = rng() * Math.PI * 2
            const radius = .45 + Math.sqrt(rng()) * 5.6
            return {
                roof,
                x: roof ? (rng() - .5) * 1.28 - .12 : Math.cos(angle) * radius,
                z: roof ? (rng() - .5) * .77 : Math.sin(angle) * radius,
                height: roof ? .5 + 2.8 * rng() : 2.1 + 4.5 * rng(),
                delay: rng() * .59,
                fall: .95 + rng() * .55,
                size: .043 + rng() * .050,
                phase: rng() * Math.PI * 2
            }
        })
        this.snow = new THREE.InstancedMesh(
            new THREE.OctahedronGeometry(1),
            new THREE.MeshBasicNodeMaterial({ color: '#f7f4ff' }),
            this.flakes.length
        )
        this.snow.name = 'giftSnow'
        this.snow.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.snow.visible = false
        this.snow.frustumCulled = false
        this.snow.userData.preventPreRender = true
        this.scene.add(this.snow)
        this.snowCar = new THREE.Vector3()
        this.snowForward = new THREE.Vector3(1, 0, 0)
        this.snowCenter = new THREE.Vector3(...treePosition)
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
            const envelope = Math.min(1, age * 4, (this.snowUntil - now) / 580)
            const car = this.game.physicalVehicle.renderPose.position
            const stillParked = Math.hypot(car.x - this.snowCar.x, car.z - this.snowCar.z) < .7
            for(let i = 0; i < this.flakes.length; i++)
            {
                const seed = this.flakes[i]
                const flying = seed.roof ? seed.height / seed.fall : 2.8
                const cycle = flying + .33 + seed.delay
                const t = (age + seed.phase / (Math.PI * 2) * cycle) % cycle
                const fadeIn = THREE.MathUtils.smoothstep(t, 0, .30)
                const fadeOut = 1 - THREE.MathUtils.smoothstep(t, flying, cycle)
                let fade = fadeIn * fadeOut
                if(seed.roof)
                {
                    // These flakes descend toward the parked roof, not into the cabin.
                    const y = this.snowRoofY + Math.max(0, seed.height - t * seed.fall)
                    const d = seed.z + .12 * Math.sin(t * 1.9 + seed.phase)
                    const forward = this.snowForward
                    flake.position.set(this.snowCar.x + seed.x * forward.x - d * forward.z, y,
                        this.snowCar.z + seed.x * forward.z + d * forward.x)
                    if(!stillParked) fade = 0
                }
                else
                {
                    const y = seed.height - t * seed.fall
                    flake.position.set(this.snowCenter.x + seed.x + .33 * t + .26 * Math.sin(t * 1.9 + seed.phase), y,
                        this.snowCenter.z + seed.z + .26 * Math.cos(t + seed.phase))
                    fade *= THREE.MathUtils.smoothstep(y, .18, .65)
                }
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
        const { position, forward } = this.game.physicalVehicle.renderPose
        this.snowCar.copy(position)
        this.snowCenter.set((treePosition[0] + position.x) * .5, 0, (treePosition[2] + position.z) * .5)
        this.snowForward.set(forward.x, 0, forward.z).normalize()
        const roof = this.game.vehicles.current.fit.colliders[1]
        this.snowRoofY = position.y + roof[1] + roof[4] + .10
        this.snowUntil = now + 4100
        this.snow.visible = true
    }

    updateGlow()
    {
        gsap.to(this.glow, { value: this.night ? 2.15 : .70, duration: .6, ease: 'sine.inOut', overwrite: true })
    }

    setGiftInteraction()
    {
        const { inputs, interactivePoints, i18n } = this.game
        // Use the parking spot on the path at the entrance to the gap.
        const p = new THREE.Vector3(41.80, 1.45, 47.75)
        this.point = interactivePoints.create(
            p,
            () => i18n.t('christmas.openGift'),
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () => this.openGift(p),
            () => inputs.interactiveButtons.addItems(['openGift']),
            () => inputs.interactiveButtons.removeItems(['openGift']),
            () => inputs.interactiveButtons.removeItems(['openGift']),
            giftInteractionRadius,
            true
        )
    }

    openGift(position)
    {
        const { player, inputs, physicalVehicle } = this.game
        if(!inputs.filters.has('wandering')) return
        if(Math.hypot(player.position.x - position.x, player.position.z - position.z) >= giftInteractionRadius) return
        if(Math.abs(physicalVehicle.xzSpeed) > 1.35) return
        const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        if(!reduce) this.playSnow()

        // An additional tap extends the single effect and the current lid action.
        this.giftTimeline?.kill()
        const eye = this.game.view.camera.position
        const gift = this.gifts[0]
        this.giftSurprise.rotation.y = Math.atan2(eye.x - gift.position.x, eye.z - gift.position.z) - gift.rotation.y
        this.giftTimeline = gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(this.giftHinge.rotation, { x: -1.2, duration: reduce ? .08 : .26, ease: 'power2.out' }, 0)
            .to(this.glow, { value: this.night ? 3.15 : 1.65, duration: .32, ease: 'sine.out' }, 0)
            .to(this.giftSurprise.position, { y: .64, duration: reduce ? .10 : .28, ease: 'back.out(1.25)' }, .13)
            .to(this.giftSurpriseLight, { opacity: 1, duration: .15 }, .20)
            .to(this.giftSurpriseLight, { opacity: .58, duration: .40 }, .41)
            .to(this.giftSurprise.position, { y: -.40, duration: reduce ? .08 : .24, ease: 'sine.inOut' }, .91)
            .to(this.giftHinge.rotation, { x: 0, duration: reduce ? .08 : .46, ease: 'power2.inOut' }, 1.07)
            .call(() => this.updateGlow(), [], 1.10)
    }
}
