import * as THREE from 'three/webgpu'

// In the SU7 cockpit the baked mirror is a disconnected island of the roof trim.
// Leave the shared GLB and its other trim untouched.
function removeBakedMirror(model)
{
    const trim = model.getObjectByName('cabin2_1')
    if(!trim?.geometry.index) return
    const { index, attributes: { position } } = trim.geometry
    const retained = []
    const mirror = i => Math.abs(position.getX(i)) < 0.18 && position.getY(i) > 1.06 && position.getZ(i) < -0.1
    for(let i = 0; i < index.count; i += 3)
    {
        const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
        if(!(mirror(a) && mirror(b) && mirror(c))) retained.push(a, b, c)
    }
    trim.geometry = trim.geometry.clone()
    trim.geometry.setIndex(retained)
}

function lensGeometry(side)
{
    const shape = new THREE.Shape()
    if(side)
    {
        shape.moveTo(-0.5, 0.27)
        shape.bezierCurveTo(-0.49, 0.52, -0.28, 0.55, 0.23, 0.45)
        shape.quadraticCurveTo(0.41, 0.42, 0.46, 0.15)
        shape.lineTo(0.5, -0.21)
        shape.quadraticCurveTo(0.51, -0.49, 0.32, -0.49)
        shape.lineTo(-0.24, -0.44)
        shape.quadraticCurveTo(-0.49, -0.41, -0.5, -0.03)
    }
    else
    {
        shape.moveTo(-0.49, 0.24)
        shape.quadraticCurveTo(-0.5, 0.49, -0.43, 0.5)
        shape.lineTo(0.43, 0.5)
        shape.quadraticCurveTo(0.5, 0.49, 0.49, 0.24)
        shape.lineTo(0.47, -0.28)
        shape.quadraticCurveTo(0.46, -0.5, 0.4, -0.5)
        shape.lineTo(-0.4, -0.5)
        shape.quadraticCurveTo(-0.46, -0.5, -0.47, -0.28)
    }
    shape.closePath()
    const geometry = new THREE.ShapeGeometry(shape)
    if(side === 1) geometry.scale(-1, 1, 1)
    const { position, uv } = geometry.attributes
    // Mirror horizontally, and account for the top-origin render texture UVs.
    for(let i = 0; i < uv.count; i++)
        uv.setXY(i, 0.5 - position.getX(i), 0.5 - position.getY(i))
    return geometry
}

function makeMirror(side)
{
    const group = new THREE.Group()
    const lens = lensGeometry(side)
    const width = side ? 256 : 448, height = side ? 144 : 112
    const target = new THREE.RenderTarget(width, height, { type: THREE.HalfFloatType })
    const camera = new THREE.PerspectiveCamera(side ? 44 : 23, width / height, 0.055, 75)
    const layer = (material, x, y, z) =>
    {
        const mesh = new THREE.Mesh(lens, new THREE.MeshBasicMaterial({ ...material, side: THREE.DoubleSide }))
        mesh.scale.set(x, y, 1)
        mesh.position.z = z
        group.add(mesh)
        return mesh
    }
    layer({ color: 0x10131b }, 1.095, side ? 1.18 : 1.25, -0.002)
    layer({ color: 0x73808d }, 1.02, side ? 1.035 : 1.07, -0.001)
    const glass = layer({ map: target.texture, color: 0xe5edf3 }, 1, 1, 0)
    glass.visible = false
    const mount = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: 0x161923 }))
    mount.scale.set(side ? 0.17 : 0.105, side ? 0.6 : 1.35, 0.009)
    mount.position.set(side * 0.42, side ? -0.54 : 0.99, -0.009)
    mount.rotation.z = side * 0.48
    group.add(mount)
    return { group, target, camera, side, glass }
}

export class Mirrors
{
    constructor(model)
    {
        removeBakedMirror(model)
        this.root = new THREE.Group()
        this.root.rotation.x = -0.09
        this.items = [0, -1, 1].map(makeMirror)
        this.root.add(...this.items.map(item => item.group))
        this.next = 0
        this.cursor = 0
    }

    layout(camera, inertia)
    {
        // Keep the glass inside the windshield edges even with a narrow field of view.
        const distance = 0.28
        const h = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
        const w = h * camera.aspect
        const portrait = camera.aspect < 1
        this.root.position.z = 0.032 * inertia / 0.653
        for(const { group, side } of this.items)
        {
            const width = side ? Math.min(w * (portrait ? 0.235 : 0.166), h * 0.31)
                : Math.min(w * (portrait ? 0.46 : 0.29), h * 0.53)
            const x = side ? side * (w * 0.485 - width * 0.54) : w * (portrait ? 0 : 0.145)
            const y = side ? 0.012 : portrait ? 0.225 : 0.351
            group.position.set(x, y * h, -distance)
            group.scale.set(width, width / (side ? 16 / 9 : 4), 1)
        }
    }

    render(game, driving)
    {
        const { scene, ticker, quality, physicalVehicle, world } = game
        if(ticker.elapsed < this.next) return
        const { renderer } = game.rendering
        const cabin = driving.cockpit.root
        const chassis = world.visualVehicle.parts.chassis
        const { position } = physicalVehicle.renderPose
        const { forward, right, yaw } = driving
        const low = quality.level === 1
        // Stagger updates. Sample directly from the GPU without reading pixels back.
        this.next = ticker.elapsed + 1 / (low ? 24 : 48)
        const item = this.items[this.cursor]
        this.cursor = (this.cursor + 1) % this.items.length
        const { camera, side, target } = item
        const scale = low ? 0.5 : 1
        target.setSize((side ? 256 : 448) * scale, (side ? 144 : 112) * scale)
        camera.position.copy(position)
            .addScaledVector(right, side * 0.73)
            .addScaledVector(forward, side ? 0.48 : -1.48)
        camera.position.y += side ? -0.31 : -0.12
        const pitch = side ? (driving.reversing ? -0.32 : -0.135) : -0.075
        camera.rotation.set(pitch, yaw + Math.PI + side * 0.39, 0, 'YXZ')

        const previous = renderer.getRenderTarget()
        const visible = chassis.visible
        const cabinVisible = cabin.visible
        try
        {
            cabin.visible = false
            chassis.visible = side !== 0
            renderer.setRenderTarget(target)
            renderer.render(scene, camera)
            item.glass.visible = true
        }
        finally
        {
            renderer.setRenderTarget(previous)
            chassis.visible = visible
            cabin.visible = cabinVisible
        }
    }
}
