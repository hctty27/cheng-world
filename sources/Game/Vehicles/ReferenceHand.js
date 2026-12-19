import * as THREE from 'three/webgpu'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const skinTone = '#c9957a'
const clamp01 = x => Math.max(0, Math.min(x, 1))
const mix = THREE.MathUtils.lerp

function ellipsoid(x, y, z, cx, cy, cz, rx, ry, rz)
{
    const dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / rz
    return (Math.sqrt(dx * dx + dy * dy + dz * dz) - 1) * Math.min(rx, ry, rz)
}

function smoothMin(a, b, radius)
{
    const d = Math.max(radius - Math.abs(a - b), 0) / radius
    return Math.min(a, b) - d * d * radius * .25
}

function segment(a, b)
{
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    return [a[0], a[1], a[2], a[3], b[3] - a[3], dx, dy, dz, 1 / (dx * dx + dy * dy + dz * dz)]
}

function fingerDistance(x, y, z, s)
{
    const t = clamp01(((x - s[0]) * s[5] + (y - s[1]) * s[6] + (z - s[2]) * s[7]) * s[8])
    const dx = x - s[0] - s[5] * t, dy = y - s[1] - s[6] * t, dz = z - s[2] - s[7] * t
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (s[3] + s[4] * t)
}

function digitBones(side)
{
    // Approximate the finger-length differences and thumb angle from the
    // hand-back and half-closed references. Coordinates are in car meters.
    const roots = [-.019, -.007, .005, .017], reaches = [.014, .021, .025, .023]
    const offsets = side < 0 ? [0, .0015, .0005, .002] : [.001, 0, 0, .001]
    const digits = roots.map((x, i) =>
    {
        const reach = reaches[i] + offsets[i], r = [.0055, .0061, .0063, .0066][i]
        return [
            [x, -.012, .020, r + .001],
            [x * 1.035, reach - .007, .017, r],
            [x * 1.036 + .001, reach, .002, r - .0006],
            [x * 1.050 + .0015, reach - .008, -.013, r - .0012]
        ]
    })
    digits.push([
        [.015, -.022, .019, .010],
        [.025, -.011, .018, .008],
        [.030, .003, .017, .0067],
        [.028, .015, .013, .0060]
    ])
    return digits.map(points => points.slice(1).map((end, i) => segment(points[i], end)))
}

const handCache = new Map()

export function referenceHandGeometry(side)
{
    if(handCache.has(side)) return handCache.get(side).clone()

    // Extract one continuous skin surface rather than leaving seams between
    // palm, knuckles, thumb and wrist. Built once per side, never per frame.
    const material = new THREE.MeshBasicMaterial()
    const n = 33, half = .059, height = .016
    const field = new MarchingCubes(n, material, false, false, 10000)
    const digits = digitBones(side)
    field.isolation = 0
    for(let k = 0; k < n; k++) for(let j = 0; j < n; j++) for(let i = 0; i < n; i++)
    {
        const x = (2 * i / n - 1) * half * side
        const y = (2 * j / n - 1) * half
        const z = (2 * k / n - 1) * half + height
        let d = ellipsoid(x, y, z, -.001, -.010, .019, .025, .024, .0118)
        d = smoothMin(d, ellipsoid(x, y, z, -.003, -.031, .020, .019, .019, .0106), .009)
        d = smoothMin(d, ellipsoid(x, y, z, .012, -.014, .016, .017, .021, .013), .005)
        for(const bones of digits)
        {
            let digit = Infinity
            for(const bone of bones) digit = smoothMin(digit, fingerDistance(x, y, z, bone), .002)
            d = smoothMin(d, digit, .004)
        }
        field.field[i + n * (j + n * k)] = -d
    }
    field.update()
    const size = field.count * 3
    const positions = field.positionArray.slice(0, size)
    const normals = field.normalArray.slice(0, size)
    const colors = new Float32Array(size)
    const skin = new THREE.Color(skinTone), knuckle = new THREE.Color('#ce9278')
    const tint = new THREE.Color(), normal = new THREE.Vector3()
    for(let i = 0; i < size; i += 3)
    {
        const x = positions[i] * half, y = positions[i + 1] * half, z = positions[i + 2] * half + height
        positions[i] = x
        positions[i + 1] = y
        positions[i + 2] = z
        normal.fromArray(normals, i).normalize().toArray(normals, i)
        const fine = Math.sin(x * 994 + y * 231) * Math.sin(z * 1303 - y * 271)
        tint.copy(skin).lerp(knuckle, .46 * THREE.MathUtils.smoothstep(y, .010, .032))
            .multiplyScalar(1 + .014 * fine + .025 * Math.sin(y * 153 + x * 60))
            .toArray(colors, i)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.computeBoundingSphere()
    field.geometry.dispose()
    material.dispose()
    handCache.set(side, geometry)
    return geometry.clone()
}

export function referenceForearm()
{
    const contour = [
        [.028, -.5], [.033, -.47], [.035, -.37], [.032, -.19],
        [.029, .03], [.025, .21], [.021, .30], [.019, .40], [.0165, .46], [.0135, .50]
    ]
    return new THREE.LatheGeometry(contour.map(p => new THREE.Vector2(...p)), 18).scale(1, 1, .68)
}

export const referenceSkinColor = skinTone

export function referenceWatch()
{
    const watch = new THREE.Group()
    watch.name = 'ultraLeftWristWatch'
    const band = new THREE.CylinderGeometry(.0219, .0219, .0145, 32, 10, true).scale(1, 1, .73)
    const colors = []
    const uv = band.attributes.uv
    const base = new THREE.Color('#cdb58f')
    for(let i = 0; i < uv.count; i++)
    {
        const u = uv.getX(i), v = uv.getY(i)
        const weave = Math.cos((u * 32 + v * 7) * Math.PI) * Math.cos((u * 32 - v * 7) * Math.PI)
        const c = base.clone().multiplyScalar(1 + .085 * weave)
        colors.push(c.r, c.g, c.b)
    }
    band.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    const strap = new THREE.Mesh(band, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .97, side: THREE.DoubleSide }))
    const bezel = new THREE.Mesh(
        new RoundedBoxGeometry(.030, .034, .006, 3, .003),
        new THREE.MeshStandardMaterial({ color: '#bac0c5', roughness: .29, metalness: .58 })
    )
    bezel.position.z = .0165
    const glass = new THREE.Mesh(
        new RoundedBoxGeometry(.0276, .0315, .0025, 3, .00125),
        new THREE.MeshStandardMaterial({ color: '#10151d', roughness: .23, metalness: .15 })
    )
    glass.position.z = .020
    const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(.002, .002, .0022, 12).rotateZ(Math.PI * .5),
        bezel.material
    )
    crown.position.set(.0152, .0055, .0165)
    watch.add(strap, bezel, glass, crown)
    return watch
}
