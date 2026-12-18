import * as THREE from 'three/webgpu'
import { color, uniform, vec4 } from 'three/tsl'
import gsap from 'gsap'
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
            object.material = object.name === 'emissive' ? this.warmLight : this.pine
        })

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.28, .38, .5, 8), this.base)
        trunk.position.set(treePosition[0], .24, treePosition[2])
        this.scene.add(trunk, tree)

        // Only the solid trunk collides; the old path and parking area stay clear.
        this.game.objects.add(null, {
            type: 'fixed',
            position: new THREE.Vector3(treePosition[0], .48, treePosition[2]),
            colliders: [{ shape: 'cuboid', parameters: [.32, .48, .32], category: 'object' }]
        })
    }

    setGifts()
    {
        const wrapping = new Map()
        this.gifts = gifts.map(([x, z, width, yaw, tint]) =>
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
            this.scene.add(gift)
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
        const { player, inputs, physicalVehicle, notifications } = this.game
        if(!inputs.filters.has('wandering')) return
        if(Math.hypot(player.position.x - position.x, player.position.z - position.z) >= 2.5) return
        if(Math.abs(physicalVehicle.xzSpeed) > 1.35) return
        const now = performance.now()
        if(now - this.openedAt < 8500) return
        this.openedAt = now

        notifications.show(
            '<div role="status"><div class="festive-title" data-i18n="christmas.title"></div><div class="festive-message" data-i18n="christmas.wish"></div></div>',
            'christmas', 7, null, 'riverside-christmas'
        )
        if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

        const scale = this.gifts[0].scale
        const width = gifts[0][2]
        gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(this.glow, { value: this.night ? 3.5 : 2.0, duration: .35, ease: 'sine.out' }, 0)
            .to(scale, { x: width * 1.1, y: width * 1.1, z: width * 1.1, duration: .3, yoyo: true, repeat: 1 }, 0)
            .call(() => this.updateGlow(), [], .75)
    }
}
