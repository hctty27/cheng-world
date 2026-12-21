import * as THREE from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { CockpitMap } from './CockpitMap.js'
import { ultraSpeedKmh, ultraWheelAngle } from './UltraCockpit.js'

const HORIZONTAL = -Math.PI / 2
const up = new THREE.Vector3(0, 1, 0)
const wheelAxis = new THREE.Vector3(-1, .23, 0).normalize()

function basic(color) { return new THREE.MeshBasicMaterial({ color }) }
function surface(color)
{
    return new THREE.MeshStandardMaterial({ color, roughness: .75, emissive: color, emissiveIntensity: .36 })
}
function trim(w, h, d, r) { return new RoundedBoxGeometry(w, h, d, 2, r) }
function at(object, [x, y, z])
{
    object.position.set(x, y, z)
    return object
}

// A face in the dashboard, facing the driver along -X. Its local X
// is chassis +Z, so left/right screen and mirror placement stays intuitive.
function face(chassis, name, spec)
{
    const group = at(new THREE.Group(), spec.center)
    group.name = name
    group.rotation.set(spec.tilt ?? -.15, HORIZONTAL, 0, 'YXZ')
    chassis.add(group)
    return group
}

function bezel(group, w, h, material)
{
    const frame = new THREE.Mesh(trim(w + .012, h + .012, .012, .0055), material)
    frame.position.z = -.006
    group.add(frame)
    return frame
}

function panel(chassis, name, spec, size, frameMaterial)
{
    const group = face(chassis, name, spec)
    bezel(group, spec.width, spec.height, frameMaterial)
    const canvas = document.createElement('canvas')
    ;[canvas.width, canvas.height] = size
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.width, spec.height),
        new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }))
    mesh.name = name + 'Face'
    // The front of the rounded bezel is at local z=0. Moving the LCD
    // slightly forward prevents the solid housing replacing its pixels.
    mesh.position.z = .003
    group.add(mesh)
    return { mesh, texture, ctx: canvas.getContext('2d') }
}

function wheelShape(style)
{
    if(style === 'yoke')
        return [[-.101,.018],[-.105,-.032],[-.078,-.063],[-.042,-.074],[.042,-.074],[.078,-.063],[.105,-.032],[.101,.018]]
    if(style === 'flat')
        return [[-.102, .002],[-.073,.068],[0,.081],[.073,.068],[.102,.002],[.083,-.052],[.056,-.066],[-.056,-.066],[-.083,-.052]]
    return Array.from({ length: 14 }, (_, i) =>
    {
        const angle = (i / 14) * Math.PI * 2
        return [ Math.cos(angle) * .093, Math.sin(angle) * .089 ]
    })
}

function buildWheel(pivot, style, leather, trimMaterial, accent, scale = 1)
{
    const local = new THREE.Group()
    local.rotation.set(-.23, HORIZONTAL, 0, 'YXZ')
    local.scale.setScalar(scale)
    pivot.add(local)
    const points = wheelShape(style).map(([x,y])=>new THREE.Vector3(x,y,0))
    const yoke = style === 'yoke'
    const grip = new THREE.CatmullRomCurve3(points, !yoke, 'centripetal')
    const rim = new THREE.Mesh(new THREE.TubeGeometry(grip, 44, yoke ? .012 : .0105, 8, !yoke), leather)
    rim.name = 'generatedWheelRim'
    local.add(rim)
    if(yoke)
        for(const p of [points[0], points.at(-1)])
        {
            const end = new THREE.Mesh(new THREE.SphereGeometry(.012, 8, 5), leather)
            end.position.copy(p)
            local.add(end)
        }
    for(const [x,y] of (yoke ? [[-.086,-.031],[.086,-.031]] : [[-.085,.013],[.085,.013],[0,-.076]]))
    {
        const bar = new THREE.Mesh(trim(Math.hypot(x,y)*.85, .019, .012, .004), trimMaterial)
        bar.position.set(x*.53, y*.53, -.004)
        bar.rotation.z = Math.atan2(y,x)
        local.add(bar)
    }
    const hub = new THREE.Mesh(trim(yoke ? .109 : .082, yoke ? .038 : .048, .025, .011), leather)
    hub.position.z = .010
    local.add(hub)
    const badge = new THREE.Mesh(trim(yoke ? .021 : .013, .009, .003, .001), accent)
    badge.position.set(0, .002, .024)
    local.add(badge)
}

function buildMirror(root, spec, frameMaterial)
{
    if(!spec) return null
    const holder = face(root, 'driverInteriorMirror', spec)
    if(!spec.factory) bezel(holder, spec.width, spec.height, frameMaterial)
    const stem = new THREE.Mesh(trim(.013, .044, .017, .004), frameMaterial)
    stem.position.set(0, spec.height / 2 + .015, -.013)
    if(spec.digital || spec.factory) stem.geometry.dispose()
    else holder.add(stem)
    const target = new THREE.RenderTarget(192, 54, { type: THREE.HalfFloatType })
    const material = new THREE.MeshBasicMaterial({ color: 0x242d38, toneMapped: false })
    const screen = new THREE.PlaneGeometry(spec.width, spec.height)
    const uv = screen.getAttribute('uv')
    // Scene render targets are vertically inverted relative to the panel;
    // the horizontal inversion provides the ordinary mirror reflection.
    for(let i=0;i<uv.count;i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i))
    const mesh = new THREE.Mesh(screen, material)
    mesh.position.z = .0025
    holder.add(mesh)
    return {
        camera: new THREE.PerspectiveCamera(30, 192 / 54, .07, 65), mesh, target, next: -Infinity,
        position: new THREE.Vector3(), aim: new THREE.Vector3(), offset: new THREE.Vector3(-1.85, -.11, 0)
    }
}

export class ModelCockpit
{
    constructor(chassis, spec)
    {
        this.chassis = chassis
        this.spec = spec
        this.root = new THREE.Group()
        this.root.name = 'modelDriverCockpit'
        this.root.visible = false
        chassis.add(this.root)

        const frame = basic(0x161c23)
        const shell = surface(spec.shell)
        const leather = surface(spec.leather ?? 0x26272a)
        const metal = surface(spec.trim ?? 0x757c82)
        const accent = basic(spec.accent)
        this.pivot = at(new THREE.Group(), spec.wheel)
        this.pivot.name = 'modelSteeringPivot'
        this.root.add(this.pivot)
        this.angle = 0
        this.axis = spec.wheelAxis ? new THREE.Vector3(...spec.wheelAxis).normalize() : wheelAxis
        this.originalMirror = spec.mirror?.factory ? chassis.getObjectsByProperty('name','modelFactoryMirrorGlass') : []
        this.original = chassis.getObjectsByProperty('name', 'modelFactorySteeringWheel')
            .map(mesh => ({ mesh, parent: mesh.parent }))
        this.hasGeneratedWheel = !this.original.length
        if(this.hasGeneratedWheel) buildWheel(this.pivot, spec.style, leather, metal, accent, spec.wheelScale)

        if(this.hasGeneratedWheel)
        {
            const column = at(new THREE.Mesh(trim(.10, .052, .056, .014), shell),
                [spec.wheel[0] + .064, spec.wheel[1] - .012, spec.wheel[2]])
            column.name = 'modelFixedSteeringColumn'
            this.root.add(column)
        }
        const speedMount = spec.speed.onWheel ?
            { ...spec.speed, center: spec.speed.center.map((value,index)=>value-spec.wheel[index]) } : spec.speed
        const speedPixels = [Math.round(160 * spec.speed.width / spec.speed.height), 160]
        this.cluster = panel(spec.speed.onWheel ? this.pivot : this.root, 'modelSpeedometer', speedMount, speedPixels, frame)
        if(spec.map)
        {
            const mapPixels = [Math.round(384 * spec.map.width / spec.map.height), 384]
            this.mapScreen = panel(this.root, 'modelCenterMap', spec.map, mapPixels, frame)
            this.map = new CockpitMap(this.mapScreen)
        }
        this.mirror = buildMirror(this.root, spec.mirror, frame)
        // Keep references even when a complete native cockpit needs no trim.
        this.materials = [frame, shell, leather, metal, accent]
    }

    set active(value)
    {
        if(this.root.visible === value) return
        this.root.visible = value
        if(value)
        {
            this.chassis.updateWorldMatrix(true, true)
            for(const { mesh } of this.original) this.pivot.attach(mesh)
            this.mirrorVisibility = this.originalMirror.map(mesh => [mesh, mesh.visible])
            for(const mesh of this.originalMirror) mesh.visible = false
            if(this.mirror) this.mirror.next = -Infinity
        }
        else
        {
            this.angle = 0
            this.pivot.quaternion.identity()
            for(const { mesh, parent } of this.original) parent.attach(mesh)
            for(const [mesh, visible] of this.mirrorVisibility ?? []) mesh.visible = visible
        }
    }

    update(game, heading, steer, speed)
    {
        this.active = true
        this.angle = ultraWheelAngle(this.angle, steer, game.ticker.deltaScaled ?? game.ticker.delta ?? 0)
        this.pivot.quaternion.setFromAxisAngle(this.axis, this.angle)
        this.updateSpeed(speed)
        if(this.map && game.map?.artwork && game.terrain && game.respawns && game.i18n)
            this.map.update(game, heading)
    }

    updateSpeed(speed)
    {
        const kmh = ultraSpeedKmh(speed)
        if(this.kmh === kmh) return
        this.kmh = kmh
        const {ctx, texture} = this.cluster
        const {width,height} = ctx.canvas ?? {width:480,height:160}
        const inset = Math.round(width * .055), track = width - inset * 2
        ctx.fillStyle='#0c1925'
        ctx.fillRect(0, 0, width, height)
        ctx.fillStyle=this.spec.displayTint
        ctx.fillRect(inset, height - 15, track, 3)
        ctx.fillRect(inset, height - 15, Math.min(kmh/180,1)*track, 7)
        ctx.fillStyle='#f8fafb'
        ctx.font='bold 82px sans-serif'
        ctx.textAlign='center'
        ctx.fillText(kmh, width / 2, height - 48)
        ctx.fillStyle=this.spec.displayTint
        ctx.font='bold 27px sans-serif'
        ctx.fillText('km/h', width / 2, height - 21)
        texture.needsUpdate=true
    }

    renderMirror(game)
    {
        if(!this.root.visible || !this.mirror || !game.physicalVehicle?.renderPose?.quaternion) return
        const m=this.mirror, elapsed=game.ticker.elapsed
        if(elapsed<m.next) return
        const low=game.quality.level===1
        m.next=elapsed+(low ? .25 : .125)
        if(m.target.width!==(low ? 96 : 192)) m.target.setSize(low?96:192,low?27:54)
        const {position,quaternion}=game.physicalVehicle.renderPose
        m.camera.position.copy(position).add(m.position.copy(m.offset).applyQuaternion(quaternion))
        m.camera.up.copy(up).applyQuaternion(quaternion)
        m.camera.lookAt(m.aim.set(-1,-.07,0).applyQuaternion(quaternion).add(m.camera.position))
        const {renderer}=game.rendering
        const previous=renderer.getRenderTarget(), wasVisible=this.chassis.visible
        try
        {
            this.chassis.visible=false
            renderer.setRenderTarget(m.target)
            renderer.render(game.scene,m.camera)
        }
        finally
        {
            this.chassis.visible=wasVisible
            renderer.setRenderTarget(previous)
        }
        if(!m.mesh.material.map)
        {
            m.mesh.material.map=m.target.texture
            m.mesh.material.color.set(0xf3f7ff)
            m.mesh.material.needsUpdate=true
        }
    }

    dispose()
    {
        this.active=false
        this.mirror?.target.dispose()
        this.cluster.texture.dispose()
        this.mapScreen?.texture.dispose()
        const materials = new Set(this.materials)
        this.root.traverse(node=> {
            if(node.isMesh)
            {
                node.geometry.dispose()
                materials.add(node.material)
            }
        })
        for(const material of materials) material.dispose()
        this.root.removeFromParent()
    }
}
