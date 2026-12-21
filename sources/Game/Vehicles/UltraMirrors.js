import * as THREE from 'three/webgpu'

const up = new THREE.Vector3(0, 1, 0)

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

export function splitUltraCabinMirrorGlass(chassis)
{
    return splitCabinMirrorGlass(chassis, /carInternal_Frame.*phong21/i, p =>
        p.x >= .1929 && p.x <= .1936 && p.y >= -.1564 && p.y <= -.1203 && Math.abs(p.z) < .0760)
}

export function splitCabinMirrorGlass(chassis, pattern, inside, facing = normal => normal.x < -.35)
{
    const frame = chassis.getObjectsByProperty('isMesh', true)
        .find(mesh => pattern.test(mesh.name))
    const bakedGeometry = frame?.geometry
    const position = bakedGeometry?.getAttribute('position')
    if(!position) return undefined

    // Extract only native mirror polygons; retain the factory shell and bezel.
    // Work in the mounted car's (+X-forward) axes.
    chassis.updateWorldMatrix(true, true)
    const toChassis = new THREE.Matrix4().copy(chassis.matrixWorld).invert().multiply(frame.matrixWorld)
    const local = Array.from({ length: position.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toChassis))
    const retained = [], lens = []
    const edge = new THREE.Vector3(), normal = new THREE.Vector3()
    const { index } = bakedGeometry
    const count = index ? index.count : position.count
    const getIndex = i => index ? index.getX(i) : i
    for(let i = 0; i < count; i += 3)
    {
        const a = getIndex(i), b = getIndex(i + 1), c = getIndex(i + 2)
        if(inside(local[a]) && inside(local[b]) && inside(local[c]) &&
            facing(normal.subVectors(local[b], local[a]).cross(edge.subVectors(local[c], local[a])).normalize()))
            lens.push(a, b, c)
        else retained.push(a, b, c)
    }
    if(!lens.length) return undefined

    // Reuse the actual polygons at the actual depth. Remove their baked
    // counterparts while the feed is shown so there is no z-fight or inset.
    const housing = bakedGeometry.clone()
    housing.setIndex(retained)
    const bounds = new THREE.Box3().setFromPoints(lens.map(i => local[i]))
    const span = bounds.getSize(new THREE.Vector3())
    const xyz = [], uv = []
    for(const i of lens)
    {
        const point = local[i]
        xyz.push(point.x, point.y, point.z)
        uv.push(1 - (point.z - bounds.min.z) / Math.max(span.z, .001),
            1 - (point.y - bounds.min.y) / Math.max(span.y, .001))
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    return { frame, bakedGeometry, housing, geometry }
}

function embeddedMirror(chassis, split, name, kind, offset)
{
    const surface = split(chassis)
    if(!surface) return undefined
    const mount = new THREE.Group()
    mount.name = name
    mount.visible = false
    chassis.add(mount)
    const glass = new THREE.Mesh(surface.geometry)
    const display = feed(kind, glass)
    if(offset) display.offset.set(...offset)
    glass.material.dispose()
    glass.material = display.material
    mount.add(glass)
    return { ...display, mount, frame: surface.frame, bakedGeometry: surface.bakedGeometry, housing: surface.housing }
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
    constructor(chassis, { splitCabin = splitUltraCabinMirrorGlass, mirrorName = 'ultraInteriorMirror', includeLeft = true, leftSurface } = {})
    {
        this.chassis = chassis
        const left = leftSurface ? embeddedMirror(chassis, leftSurface.split, leftSurface.name, 'left', leftSurface.offset)
            : includeLeft ? leftMirror(chassis) : undefined
        this.feeds = [ embeddedMirror(chassis, splitCabin, mirrorName, 'cabin'), left ].filter(Boolean)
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
                feed.frame.geometry = feed.bakedGeometry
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
            if(feed.mount)
            {
                feed.frame.geometry = feed.housing
                feed.glass.visible = true
            }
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
                feed.housing.dispose()
            }
            else feed.geometry.dispose()
        }
    }
}
