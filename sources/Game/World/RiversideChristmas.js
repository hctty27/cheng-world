import * as THREE from 'three/webgpu'
import { color, uniform, vec4 } from 'three/tsl'
import gsap from 'gsap'
import { alea } from 'seedrandom'
import { InteractivePoints } from '../InteractivePoints.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

// On the landing-side grass, a few metres off the lower wooden bridge.
const treePosition = [42.8, 0, 48.6]
const gifts = [
    // x, z, half-width, yaw, wrapping
    [41.2, 46.1, .52, -.32, '#b53635'],
    [43.4, 46.3, .39, .24, '#397f65'],
    [44.7, 48.0, .34, -.45, '#b53635'],
    [41.1, 49.0, .29, .37, '#397f65']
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
        this.openedAt = -Infinity

        this.pine = new MeshDefaultMaterial({ colorNode: color('#386739'), side: THREE.DoubleSide })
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
        const tree = this.game.resources.riversideChristmasTree.scene.clone(true)
        const body = tree.getObjectByName('christmasTreeBody')
        if(!body) return

        // The original asset bakes the body and the ornament mesh in shared space.
        const origin = body.position.clone()
        for(const child of tree.children)
            child.position.sub(origin)
        // Restore the exact authoring offset for all parts, including the string lights.
        // The root is raised slightly to keep the bottom branches clear of the grass.
        tree.position.set(...treePosition)
        tree.position.y = .15
        tree.traverse(object =>
        {
            if(!object.isMesh) return
            if(object.name === 'emissive') object.visible = false
            else object.material = this.pine
        })

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.28, .38, .5, 8), this.base)
        trunk.position.set(treePosition[0], .24, treePosition[2])
        this.scene.add(trunk, tree)
        this.decorateTree(body)
        this.setNightGlints()

        // Only the solid trunk collides; the old path and parking area stay clear.
        this.game.objects.add(null, {
            type: 'fixed',
            position: new THREE.Vector3(treePosition[0], .48, treePosition[2]),
            colliders: [{ shape: 'cuboid', parameters: [.32, .48, .32], category: 'object' }]
        })
    }

    decorateTree(body)
    {
        body.updateWorldMatrix(true, false)
        const ray = new THREE.Raycaster()
        const origin = new THREE.Vector3()
        const direction = new THREE.Vector3()
        const mark = new THREE.Object3D()
        const decorate = (geometry, material, count, place) =>
        {
            const mesh = new THREE.InstancedMesh(geometry, material, count)
            let n = 0
            for(let i = 0; i < count; i++)
            {
                const [angle, height, scale] = place(i)
                const x = Math.cos(angle)
                const z = Math.sin(angle)
                ray.set(origin.set(treePosition[0] + 3 * x, height, treePosition[2] + 3 * z), direction.set(-x, 0, -z))
                const hit = ray.intersectObject(body, false)[0]
                if(!hit) continue
                mark.position.copy(hit.point).addScaledVector(direction, -scale * .62)
                mark.scale.setScalar(scale)
                mark.updateMatrix()
                mesh.setMatrixAt(n++, mark.matrix)
            }
            mesh.count = n
            this.scene.add(mesh)
        }

        const sphere = new THREE.IcosahedronGeometry(1, 1)
        decorate(sphere, this.warmLight, 90, i =>
            [i * .39, .62 + i * .047, i % 4 === 0 ? .059 : .041])
        const ruby = new MeshDefaultMaterial({ colorNode: color('#b62d48') })
        decorate(sphere, ruby, 21, i =>
            [i * 2.39996, .72 + (i % 7) * .494 + .075 * Math.floor(i / 7), .103])
        decorate(sphere, this.gold, 12, i =>
            [i * 2.63 + .52, .84 + (i % 6) * .57 + .07 * Math.floor(i / 6), .078])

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
        star.position.set(treePosition[0], 5.56, treePosition[2])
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

            const gift = this.game.resources.riversideChristmasGift.scene.clone(true)
            gift.scale.setScalar(width)
            gift.position.set(x, width * .96 + .035, z)
            gift.rotation.y = yaw
            gift.traverse(object =>
            {
                if(object.isMesh)
                    object.material = object.name === 'giftRibbon' ? this.gold : wrapping.get(tint)
            })
            // The first gift is the stationary interaction marker. The other three
            // are light, sleeping props, using the same sync and reset as the map's objects.
            if(index === 0)
            {
                this.scene.add(gift)
            }
            else
            {
                const extent = width * .957
                const object = this.game.objects.add(
                    { model: gift, parent: this.scene, updateMaterials: false, castShadow: false, receiveShadow: false },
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
    }

    playSnow()
    {
        const clock = { value: 0 }
        const flake = new THREE.Object3D()
        const paint = () =>
        {
            for(let i = 0; i < this.flakes.length; i++)
            {
                const seed = this.flakes[i]
                const t = clock.value - seed.delay
                const y = seed.y - t * seed.fall
                const fade = THREE.MathUtils.smoothstep(t, 0, .3) *
                    (1 - THREE.MathUtils.smoothstep(clock.value, 2.15, 3)) *
                    THREE.MathUtils.smoothstep(y, .18, .65)
                flake.position.set(seed.x + .3 * t + .28 * Math.sin(t * 1.9 + seed.phase), y, seed.z + .26 * Math.cos(t + seed.phase))
                flake.rotation.set(t, seed.phase, t * .65)
                flake.scale.setScalar(seed.size * fade)
                flake.updateMatrix()
                this.snow.setMatrixAt(i, flake.matrix)
            }
            this.snow.instanceMatrix.needsUpdate = true
        }
        paint()
        this.snow.visible = true
        gsap.to(clock, { value: 3, duration: 3, ease: 'none', onUpdate: paint, onComplete: () => { this.snow.visible = false } })
    }

    updateGlow()
    {
        gsap.to(this.glow, { value: this.night ? 2.15 : .70, duration: .6, ease: 'sine.inOut', overwrite: true })
    }

    setGiftInteraction()
    {
        const { inputs, interactivePoints, i18n } = this.game
        const p = new THREE.Vector3(41.2, 1.15, 46.1)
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
        const now = performance.now()
        if(now - this.openedAt < 8500) return
        this.openedAt = now

        if(!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
            this.playSnow()

        const scale = this.gifts[0].scale
        const width = gifts[0][2]
        gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(this.glow, { value: this.night ? 3.5 : 2.0, duration: .35, ease: 'sine.out' }, 0)
            .to(scale, { x: width * 1.1, y: width * 1.1, z: width * 1.1, duration: .3, yoyo: true, repeat: 1 }, 0)
            .call(() => this.updateGlow(), [], .75)
    }
}
