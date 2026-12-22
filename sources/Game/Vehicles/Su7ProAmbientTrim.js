import {
    BufferGeometry, CatmullRomCurve3, DoubleSide, Float32BufferAttribute,
    Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector2, Vector3
} from 'three/webgpu'
import { proInteriorTrim } from './su7ProCabinParts.js'

const referenceWidth = 1280, referenceHeight = 800
const consoleLip = [
    [581, 433], [576, 464], [571, 505], [567, 543], [568, 551], [577, 557],
    [599, 561], [640, 562], [681, 561], [703, 557], [712, 551], [713, 543],
    [709, 505], [704, 464], [699, 433]
]

// Bake the lighting onto the matching surfaces of the pinned cockpit model.
// This calibration view is used only at creation; nothing is tied to the
// player's viewport, and trim, wheel, and screen still occlude the light.
export function createSu7ProAmbientTrim(chassis)
{
    const interior = chassis.getObjectsByProperty('isMesh', true)
    const dash = interior.find(mesh => proInteriorTrim.test(mesh.name))
    const consoleTop = interior.find(mesh => /SM_Interior.*_Base_056_.*Details_Grid/i.test(mesh.name))
    if(!dash || !consoleTop) return null

    chassis.updateWorldMatrix(true, true)
    const camera = new PerspectiveCamera(72, referenceWidth / referenceHeight, .025, 20)
    camera.position.set(-.28, -.15, 0)
    camera.lookAt(.37, -.44, 0)
    camera.updateMatrixWorld()
    const ray = new Raycaster()
    const ndc = new Vector2()
    const positions = [], alphas = []
    const project = (x, y, surfaces, accept, alpha) =>
    {
        ray.setFromCamera(ndc.set(2 * x / referenceWidth - 1, 1 - 2 * y / referenceHeight), camera)
        const towardSurface = ray.ray.direction.clone()
        ray.ray.origin.applyMatrix4(chassis.matrixWorld)
        ray.ray.direction.transformDirection(chassis.matrixWorld)
        const hit = ray.intersectObjects(surfaces, false)[0]
        if(!hit) return null
        const p = chassis.worldToLocal(hit.point)
        if(!accept(p)) return null
        return { p: p.addScaledVector(towardSurface, -.0013), alpha }
    }
    const face = (a, b, c) =>
    {
        if(!a || !b || !c || !(a.alpha || b.alpha || c.alpha)) return
        // Skip over discontinuities, e.g. the gap between trim and door.
        if(Math.max(a.p.distanceTo(b.p), b.p.distanceTo(c.p), c.p.distanceTo(a.p)) > .031) return
        for(const { p, alpha } of [a,b,c])
        {
            positions.push(p.x, p.y, p.z)
            alphas.push(1, 1, 1, alpha)
        }
    }
    const grid = (columns, rows, sample) =>
    {
        let previous = null
        for(let i = 0; i <= columns; i++)
        {
            const current = Array.from({length: rows + 1}, (_, j) => sample(i / columns, j / rows))
            if(previous)
            {
                for(let j = 0; j < rows; j++)
                {
                    face(previous[j], current[j], previous[j + 1])
                    face(current[j], current[j + 1], previous[j + 1])
                }
            }
            previous = current
        }
    }

    for(const side of [-1, 1])
    {
        // A reflected pool at each dash/door junction, not a visible strip
        // across the face of the dashboard or the red decorative inlay.
        grid(14, 12, (u, v) => {
            const y = 330 + v * 69
            const dx = u * 2 - 1, dy = (v - .43) * 2.1
            const x = 218 + 16 * dx + 12 * dy * dy + 7 * dy
            const alpha = .72 * Math.max(0, 1 - dx * dx - dy * dy) ** 2
                * Math.min(1, v * 13, (1 - v) * 11)
            return project(side < 0 ? x : referenceWidth - x, y, [dash],
                ({x,y,z}) => x > .28 && x < .44 && y > -.45 && y < -.327 && side * z > .47 && side * z < .555,
                alpha)
        })
    }

    const curve = new CatmullRomCurve3(consoleLip.map(([x,y]) => new Vector3(x,y,0)))
    grid(54, 6, (u, v) => {
        const p = curve.getPointAt(u)
        const d = curve.getTangentAt(u)
        const across = 2 * v - 1
        const skirt = across * 3.8
        const alpha = Math.max(0, 1 - Math.abs(across)) ** 1.35
            * Math.min(1, u * 23, (1 - u) * 23)
        return project(p.x - d.y * skirt, p.y + d.x * skirt, [dash, consoleTop],
            ({x,y,z}) => x > .11 && x < .425 && y > -.538 && y < -.494 && Math.abs(z) < .10,
            alpha)
    })

    if(!positions.length) return null
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(alphas, 4))
    const trim = new Mesh(geometry, new MeshBasicMaterial({
        color: '#ffc185', vertexColors: true, transparent: true,
        opacity: 0, depthWrite: false, toneMapped: false, side: DoubleSide
    }))
    trim.name = 'su7ProAmbientTrim'
    trim.visible = false
    chassis.add(trim)
    return trim
}
