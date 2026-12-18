import * as THREE from 'three/webgpu'

const mirrorSurfaces = [
    { kind: 'cabin', pattern: /carInternal_Frame_Bottom.*_Mirrors_0$/i, size: [ 256, 72 ], fov: 28, side: 0 },
    { kind: 'left', pattern: /carRearviewMirror_2.*_Mirrors_0$/i, size: [ 216, 108 ], fov: 38, side: -1 },
    { kind: 'right', pattern: /carRearviewMirror_3.*_Mirrors_0$/i, size: [ 216, 108 ], fov: 38, side: 1 }
]
const near = .06
const far = 70
const up = new THREE.Vector3(0, 1, 0)

function createFeed(meshes, chassis, { kind, pattern, size, fov, side })
{
    const glass = meshes.find(mesh => pattern.test(mesh.name))
    const baseGeometry = glass?.geometry
    const position = baseGeometry?.getAttribute('position')
    if(!position?.count) return undefined

    // This YU7 already has separate lens meshes. Reuse every original glass
    // vertex but leave the enclosing black bezel, housing and stalk alone.
    const toChassis = new THREE.Matrix4().copy(chassis.matrixWorld).invert().multiply(glass.matrixWorld)
    const point = new THREE.Vector3()
    const local = Array.from({ length: position.count }, (_, i) =>
        point.clone().fromBufferAttribute(position, i).applyMatrix4(toChassis))
    const bounds = new THREE.Box3().setFromPoints(local)
    // +X is forward and -Z is the driver's left. Guard against mismatched
    // versions of this asset rather than painting an unrelated mesh.
    const offset = bounds.getCenter(new THREE.Vector3())
    if(side ? offset.z * side < .55 : Math.abs(offset.z) > .12) return undefined

    const span = bounds.getSize(new THREE.Vector3())
    const geometry = baseGeometry.clone()
    const uv = new Float32Array(local.length * 2)
    for(let i = 0; i < local.length; i++)
    {
        uv[i * 2] = 1 - (local[i].z - bounds.min.z) / Math.max(span.z, .001)
        uv[i * 2 + 1] = 1 - (local[i].y - bounds.min.y) / Math.max(span.y, .001)
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))

    // Aim side feeds down their respective adjacent lanes. The cabin feed is
    // centered on the road (virtual camera just aft of the bumper).
    if(side) offset.x -= .03
    else offset.set(-1.72, -.12, 0)
    const target = new THREE.RenderTarget(...size, { type: THREE.HalfFloatType })
    const camera = new THREE.PerspectiveCamera(fov, size[0] / size[1], near, far)
    const material = new THREE.MeshBasicMaterial({ map: target.texture, color: 0xebf2f9, side: THREE.DoubleSide })

    return {
        kind, glass, baseGeometry, baseMaterial: glass.material, geometry, bounds, offset, size,
        back: new THREE.Vector3(-1, side ? -.11 : -.065, side * .26).normalize(),
        camera, target, material, last: -Infinity, ready: false
    }
}

export class Yu7Mirrors
{
    constructor(chassis)
    {
        this.chassis = chassis
        chassis.updateWorldMatrix(true, true)
        const meshes = chassis.getObjectsByProperty('isMesh', true)
        this.feeds = mirrorSurfaces.map(surface => createFeed(meshes, chassis, surface)).filter(Boolean)
        this.visible = false
        this.last = -Infinity
        this.position = new THREE.Vector3()
        this.direction = new THREE.Vector3()
        this.frustum = new THREE.Frustum()
        this.projection = new THREE.Matrix4()
        this.worldBounds = new THREE.Box3()
    }

    set active(value)
    {
        if(value === this.visible) return
        this.visible = value
        this.last = -Infinity
        for(const feed of this.feeds)
        {
            feed.last = -Infinity
            feed.ready = false
            feed.glass.geometry = feed.baseGeometry
            feed.glass.material = feed.baseMaterial
        }
    }

    render(game)
    {
        if(!this.visible || !this.feeds.length) return
        const { elapsed } = game.ticker
        const low = game.quality.level === 1
        const interval = 1 / (low ? 10 : 20)
        if(elapsed - this.last + 1e-6 < interval) return

        const view = game.view.camera
        view.updateMatrixWorld()
        this.projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
        this.frustum.setFromProjectionMatrix(this.projection, view.coordinateSystem, view.reversedDepth)
        this.chassis.updateWorldMatrix(true, false)
        // No render for mirrors outside the current view (normally the right
        // mirror); share Ultra's total render budget across visible feeds.
        const feed = this.feeds.filter(candidate => elapsed - candidate.last + 1e-6 >= interval * 2 &&
            this.frustum.intersectsBox(this.worldBounds.copy(candidate.bounds).applyMatrix4(this.chassis.matrixWorld)))
            .sort((a, b) => a.last === b.last ? 0 : a.last - b.last)[0]
        if(!feed) return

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
            this.chassis.visible = false
            renderer.setRenderTarget(target)
            renderer.render(game.scene, camera)
        }
        finally
        {
            this.chassis.visible = shown
            renderer.setRenderTarget(previous)
        }
        this.last = feed.last = elapsed
        if(!feed.ready)
        {
            feed.ready = true
            feed.glass.geometry = feed.geometry
            feed.glass.material = feed.material
        }
    }

    dispose()
    {
        this.active = false
        for(const feed of this.feeds)
        {
            feed.target.dispose()
            feed.material.dispose()
            feed.geometry.dispose()
        }
    }
}
