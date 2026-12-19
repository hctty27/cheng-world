import * as THREE from 'three/webgpu'
import { alea } from 'seedrandom'

const tiers = [
    [.58, 1.84], [.96, 1.76], [1.38, 1.64], [1.84, 1.49], [2.28, 1.35],
    [2.72, 1.19], [3.16, 1.01], [3.61, .84], [4.04, .65], [4.46, .48], [4.84, .31], [5.13, .17]
]

/** One mesh, shaded spruce sprays with staggered, slightly sagging tips. */
export function createRiversideFir()
{
    const rng = alea('riverside-spruce-v2')
    const vertices = []
    const colors = []
    const tips = []
    const tones = ['#173f32', '#285340', '#38674b', '#4a7c59', '#6b9a74'].map(x => new THREE.Color(x))
    const triangle = (a, b, c, tone, highlight) =>
    {
        vertices.push(...a, ...b, ...c)
        colors.push(tone.r, tone.g, tone.b, tone.r, tone.g, tone.b, highlight.r, highlight.g, highlight.b)
    }
    const spray = (x, y, z, theta, length, halfWidth, drop, tint) =>
    {
        const dx = Math.cos(theta)
        const dz = Math.sin(theta)
        const a = [x, y, z]
        const tip = [x + length * dx, y + drop, z + length * dz]
        const ridge = [x + .54 * length * dx, y + .16 * length, z + .54 * length * dz]
        const left = [x + .50 * length * dx - dz * halfWidth, y - .09 * length, z + .50 * length * dz + dx * halfWidth]
        const right = [x + .64 * length * dx + dz * halfWidth, y - .08 * length, z + .64 * length * dz - dx * halfWidth]
        triangle(a, left, ridge, tones[tint], tones[tint + 1])
        triangle(ridge, left, tip, tones[tint + 1], tones[Math.min(tint + 2, 4)])
        triangle(a, ridge, right, tones[tint], tones[Math.max(0, tint - 1)])
        triangle(ridge, tip, right, tones[tint], tones[tint + 1])
        triangle(a, right, tip, tones[0], tones[tint])
        triangle(a, tip, left, tones[0], tones[tint])
        return tip
    }

    for(let tier = 0; tier < tiers.length; tier++)
    {
        const [height, radius] = tiers[tier]
        const count = Math.max(7, 14 - Math.floor(tier / 2))
        for(let i = 0; i < count; i++)
        {
            const angle = i / count * Math.PI * 2 + tier * 2.4 + (rng() - .5) * .17
            const dx = Math.cos(angle)
            const dz = Math.sin(angle)
            const tint = (rng() * 3) | 0
            const y = height + (rng() - .45) * .095
            const size = radius * (.91 + rng() * .09)
            const tip = spray(dx * .08 * size, y + .32, dz * .08 * size, angle,
                size * .92, size * .31, -.32 - .04 * rng(), tint)
            // Split, overlapping sprays avoid the flat outline of stacked cones.
            for(let j = 0; j < 7; j++)
            {
                const side = j % 2 === 0 ? 1 : -1
                const root = (.25 + .081 * j) * size
                spray(dx * root, y + .23 - .034 * j, dz * root, angle + side * (.92 - .081 * j),
                    (.53 - .050 * j) * size, (.125 - .010 * j) * size, -.16 - .017 * j, (tint + j) % 3)
            }
            const heightRatio = (5.45 - height) / 5
            tips.push([tip[0] * 1.013, tip[1] + .035 + .060 * heightRatio, tip[2] * 1.013])
        }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('needleTone', new THREE.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    return { geometry, tips }
}

/** Keep the trunk and dense parts solid without stopping the car at wispy tips. */
export function createFirHull()
{
    const rings = [[.02, .39], [.48, 1.08], [1.03, 1.26], [2.40, 1.04], [3.75, .70], [5.15, .20], [5.52, .09]]
    const points = []
    for(const [y, r] of rings)
        for(let i = 0; i < 16; i++)
        {
            const angle = Math.PI * 2 * i / 16
            points.push(Math.cos(angle) * r, y, Math.sin(angle) * r)
        }
    return new Float32Array(points)
}
