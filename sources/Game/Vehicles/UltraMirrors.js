import * as THREE from 'three/webgpu'
import { mountUltraDisplay } from './ultraDisplayMount.js'

const up = new THREE.Vector3(0, 1, 0)
const centerMirror = mountUltraDisplay({ center: [ .1932, -.1384, 0 ], width: .1532, height: .0374, inset: .0025, clearance: .0032 })

function feed(kind, glass)
{
    const cabin = kind === 'cabin'
    const size = cabin ? [ 256, 72 ] : [ 216, 108 ]
    const target = new THREE.RenderTarget(...size, { type: THREE.HalfFloatType })
    return {
        kind, glass, target, size, next: -Infinity, ready: false,
        camera: new THREE.PerspectiveCamera(cabin ? 28 : 36, size[0] / size[1], .06, 70),
        offset: new THREE.Vector3(cabin ? -1.65 : -1.22, cabin ? -.1 : -.22, cabin ? 0 : -.79),
        back: new THREE.Vector3(-1, -.065, cabin ? 0 : -.23).normalize(),
        material: new THREE.MeshBasicMaterial({ map: target.texture, color: 0xebf2f9, side: THREE.DoubleSide })
    }
}

function cabinMirror(chassis)
{
    // The glass is baked into the Ultra's carInternal_Frame geometry, so
    // place the live lens directly over the measured rear-facing glass island.
    const shape = new THREE.Shape()
    shape.moveTo(-.082, .021)
    shape.quadraticCurveTo(-.088, .021, -.089, .012)
    shape.lineTo(-.086, -.015)
    shape.quadraticCurveTo(-.085, -.023, -.075, -.023)
    shape.lineTo(.075, -.023)
    shape.quadraticCurveTo(.085, -.023, .086, -.015)
    shape.lineTo(.089, .012)
    shape.quadraticCurveTo(.088, .021, .082, .021)
    shape.closePath()
    const geometry = new THREE.ShapeGeometry(shape)
    const { uv, position } = geometry.attributes
    for(let i = 0; i < uv.count; i++)
        uv.setXY(i, .5 - position.getX(i) / .178, .5 - position.getY(i) / .044)
    const mount = new THREE.Group()
    mount.name = 'ultraInteriorMirror'
    mount.position.set(...centerMirror.center)
    mount.rotation.y = -Math.PI / 2
    mount.scale.set(centerMirror.width / .178, centerMirror.height / .044, 1)
    mount.visible = false
    chassis.add(mount)
    const glass = new THREE.Mesh(geometry)
    const display = feed('cabin', glass)
    glass.material.dispose()
    glass.material = display.material
    mount.add(glass)
    return { ...display, mount }
}

function leftMirror(chassis)
{
    chassis.updateWorldMatrix(true, true)
    const point = new THREE.Vector3()
    const candidates = chassis.getObjectsByProperty('isMesh', true)
        .filter(mesh => /carRearviewMirror_[12].*CHROME_Logo/i.test(mesh.name))
        .map(mesh =>
        {
            mesh.geometry.computeBoundingBox()
            mesh.geometry.boundingBox.getCenter(point)
            mesh.localToWorld(point)
            return { mesh, z: chassis.worldToLocal(point).z }
        })
        .sort((a, b) => a.z - b.z)
    const glass = candidates.find(candidate => candidate.z < -.5)?.mesh
    if(!glass) return undefined

    // Keep the original silhouette, replacing just the left glass while driving.
    const baseMaterial = glass.material, baseGeometry = glass.geometry
    const geometry = baseGeometry.clone()
    const positions = geometry.getAttribute('position')
    const uv = new Float32Array(positions.count * 2)
    const bounds = new THREE.Box3()
    const local = []
    for(let i = 0; i < positions.count; i++)
    {
        glass.localToWorld(point.fromBufferAttribute(positions, i))
        chassis.worldToLocal(point)
        bounds.expandByPoint(point)
        local.push(point.clone())
    }
    const span = bounds.getSize(new THREE.Vector3())
    for(let i = 0; i < local.length; i++)
    {
        uv[i * 2] = 1 - (local[i].z - bounds.min.z) / Math.max(span.z, .001)
        uv[i * 2 + 1] = 1 - (local[i].y - bounds.min.y) / Math.max(span.y, .001)
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    return { ...feed('left', glass), baseMaterial, baseGeometry, geometry }
}

export class UltraMirrors
{
    constructor(chassis)
    {
        this.chassis = chassis
        this.feeds = [ cabinMirror(chassis), leftMirror(chassis) ].filter(Boolean)
        this.visible = false
        this.position = new THREE.Vector3()
        this.direction = new THREE.Vector3()
    }

    set active(value)
    {
        if(value === this.visible) return
        this.visible = value
        for(const feed of this.feeds)
        {
            feed.next = -Infinity
            feed.ready = false
            if(feed.mount)
            {
                feed.mount.visible = value
                feed.glass.visible = false
            }
            else
            {
                feed.glass.geometry = feed.baseGeometry
                feed.glass.material = feed.baseMaterial
            }
        }
    }

    render(game)
    {
        if(!this.visible) return
        const { elapsed } = game.ticker
        // Alternate passes. Each mirror refreshes at up to 10 Hz (5 Hz on
        // low quality), but only one extra scene render is made per frame.
        const feed = this.feeds.filter(candidate => elapsed >= candidate.next)
            .sort((a, b) => a.next === b.next ? 0 : a.next - b.next)[0]
        if(!feed) return
        const low = game.quality.level === 1
        feed.next = elapsed + 1 / (low ? 5 : 10)
        const { camera, target, size } = feed
        target.setSize(low ? size[0] / 2 : size[0], low ? size[1] / 2 : size[1])
        const { position, quaternion } = game.physicalVehicle.renderPose
        camera.position.copy(position).add(this.position.copy(feed.offset).applyQuaternion(quaternion))
        camera.up.copy(up).applyQuaternion(quaternion)
        camera.lookAt(this.direction.copy(feed.back).applyQuaternion(quaternion).add(camera.position))
        const { renderer } = game.rendering
        const previous = renderer.getRenderTarget()
        const shown = this.chassis.visible
        try
        {
            // Both mirrors are children of the car. Exclude the whole car to
            // avoid self-occlusion and sampling an active render target.
            this.chassis.visible = false
            renderer.setRenderTarget(target)
            renderer.render(game.scene, camera)
        }
        finally
        {
            this.chassis.visible = shown
            renderer.setRenderTarget(previous)
        }
        if(!feed.ready)
        {
            feed.ready = true
            feed.glass.material = feed.material
            if(feed.geometry) feed.glass.geometry = feed.geometry
            if(feed.mount) feed.glass.visible = true
        }
    }

    dispose()
    {
        this.active = false
        for(const feed of this.feeds)
        {
            feed.target.dispose()
            feed.material.dispose()
            if(feed.mount)
            {
                feed.mount.removeFromParent()
                feed.glass.geometry.dispose()
            }
            else feed.geometry.dispose()
        }
    }
}
