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

function lensGeometry()
{
    const shape = new THREE.Shape()
    shape.moveTo(-0.49, 0.24)
    shape.quadraticCurveTo(-0.5, 0.49, -0.43, 0.5)
    shape.lineTo(0.43, 0.5)
    shape.quadraticCurveTo(0.5, 0.49, 0.49, 0.24)
    shape.lineTo(0.47, -0.28)
    shape.quadraticCurveTo(0.46, -0.5, 0.4, -0.5)
    shape.lineTo(-0.4, -0.5)
    shape.quadraticCurveTo(-0.46, -0.5, -0.47, -0.28)
    shape.closePath()
    const geometry = new THREE.ShapeGeometry(shape)
    const { position, uv } = geometry.attributes
    // Mirror horizontally, and account for the top-origin render texture UVs.
    for(let i = 0; i < uv.count; i++)
        uv.setXY(i, 0.5 - position.getX(i), 0.5 - position.getY(i))
    return geometry
}

function makeMirror()
{
    const group = new THREE.Group()
    const lens = lensGeometry()
    const width = 448, height = 112
    const target = new THREE.RenderTarget(width, height, { type: THREE.HalfFloatType })
    const camera = new THREE.PerspectiveCamera(23, width / height, 0.055, 75)
    const layer = (material, x, y, z) =>
    {
        const mesh = new THREE.Mesh(lens, new THREE.MeshBasicMaterial({ ...material, side: THREE.DoubleSide }))
        mesh.scale.set(x, y, 1)
        mesh.position.z = z
        group.add(mesh)
        return mesh
    }
    layer({ color: 0x10131b }, 1.095, 1.25, -0.002)
    layer({ color: 0x73808d }, 1.02, 1.07, -0.001)
    const glass = layer({ map: target.texture, color: 0xe5edf3 }, 1, 1, 0)
    glass.visible = false
    const mount = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: 0x161923 }))
    mount.scale.set(0.105, 1.35, 0.009)
    mount.position.set(0, 0.99, -0.009)
    group.add(mount)
    return { group, target, camera, glass }
}

const mirrorLocal = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.075, Math.PI, 0, 'YXZ'))

export class RearViewMirror
{
    constructor(model)
    {
        removeBakedMirror(model)
        this.root = new THREE.Group()
        this.root.rotation.x = -0.09
        this.display = makeMirror()
        this.root.add(this.display.group)
        this.offset = new THREE.Vector3()
        this.next = 0
    }

    layout(camera, inertia)
    {
        // Keep the glass inside the windshield edges even with a narrow field of view.
        const distance = 0.28
        const h = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
        const w = h * camera.aspect
        const portrait = camera.aspect < 1
        this.root.position.z = 0.032 * inertia / 0.653
        const width = Math.min(w * (portrait ? 0.46 : 0.29), h * 0.53)
        this.display.group.position.set(w * (portrait ? 0 : 0.145), h * (portrait ? 0.225 : 0.351), -distance)
        this.display.group.scale.set(width, width / 4, 1)
    }

    render(game, driving)
    {
        const { scene, ticker, quality, physicalVehicle, visualVehicle } = game
        if(ticker.elapsed < this.next) return
        const { renderer } = game.rendering
        const cabin = driving.cockpit.root
        const chassis = visualVehicle.parts.chassis
        const { position } = physicalVehicle.renderPose
        const low = quality.level === 1
        // Preserve the centre mirror's refresh budget without rendering side views.
        this.next = ticker.elapsed + 1 / (low ? 8 : 16)
        const { camera, target, glass } = this.display
        target.setSize(low ? 224 : 448, low ? 56 : 112)
        if(driving.orientation)
        {
            this.offset.set(0, -0.12, 1.48).applyQuaternion(driving.orientation)
            camera.position.copy(position).add(this.offset)
            camera.quaternion.copy(driving.orientation).multiply(mirrorLocal)
        }
        else
        {
            camera.position.copy(position).addScaledVector(driving.forward, -1.48)
            camera.position.y -= 0.12
            camera.rotation.set(-0.075, driving.yaw + Math.PI, 0, 'YXZ')
        }

        const previous = renderer.getRenderTarget()
        const visible = chassis.visible
        const cabinVisible = cabin.visible
        try
        {
            cabin.visible = false
            chassis.visible = false
            renderer.setRenderTarget(target)
            renderer.render(scene, camera)
            glass.visible = true
        }
        finally
        {
            renderer.setRenderTarget(previous)
            chassis.visible = visible
            cabin.visible = cabinVisible
        }
    }
}
