import { CatmullRomCurve3, Vector3, MathUtils } from 'three/webgpu'
import { SplineRoad } from '../../world/roads/SplineRoad.js'

function mouth(ring, [x, z], side) {
    let best = Infinity,
        index = 0
    ring.centers.forEach((p, i) => {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2
        if (d < best) {
            best = d
            index = i
        }
    })
    return { index, side, span: Math.round((6.4 * ring.centers.length) / ring.length) }
}

/** @param {SplineRoad} ring @param {import("./routes.ts").Plan} plan */
export function makeRoute(ring, plan) {
    const from = mouth(ring, plan.from, plan.side),
        to = mouth(ring, plan.to, plan.side)
    function edge(m, offset = 0) {
        const i = (m.index + offset + ring.centers.length) % ring.centers.length
        return new Vector3().fromArray(ring.vertices, 6 * i + (m.side > 0 ? 3 : 0))
    }
    const curve = new CatmullRomCurve3(
        [edge(from), ...plan.via.map((p) => new Vector3(...p)), edge(to)],
        false,
        'centripetal'
    )
    const length = curve.getLength(),
        steps = Math.ceil(length / 1.45)
    // Leave room for the flared mouths, which follow the exact boundary of the ring.
    const centers = [edge(from)]
    for (let j = 0; j <= steps; j++) centers.push(curve.getPointAt((5 + ((length - 10) * j) / steps) / length))
    centers.push(edge(to))
    const vertices = [],
        indices = [],
        fence = [],
        walls = []
    const sides = [[], []]
    const normals = centers.map((p, i) => {
        const t = centers[Math.min(i + 1, centers.length - 1)].clone().sub(centers[Math.max(0, i - 1)])
        return new Vector3(-t.z, 0, t.x).normalize()
    })
    const end = centers.length - 1
    const pads = plan.id === 'beach' || plan.id === 'garage'
    centers.forEach((p, i) => {
        const widen =
            pads && (plan.id === 'beach' || p.x < -15)
                ? MathUtils.smoothstep(p.z, plan.id === 'beach' ? 44 : 43, plan.id === 'beach' ? 56 : 51) *
                  (1 - MathUtils.smoothstep(p.z, plan.id === 'beach' ? 88 : 76, plan.id === 'beach' ? 99 : 84))
                : 0
        for (const s of [0, 1]) {
            const sign = s * 2 - 1
            const w = 5 + (s === (plan.id === 'beach' ? 1 : 0) ? widen * 8 : 0)
            const q =
                i === 0
                    ? edge(from, -sign * from.side * from.span)
                    : i === end
                      ? edge(to, sign * to.side * to.span)
                      : p.clone().addScaledVector(normals[i], w * sign)
            sides[s].push(q)
            vertices.push(q.x, q.y, q.z)
            const a = fence.length / 3
            fence.push(q.x, q.y - 0.17, q.z, q.x, q.y + 1.06, q.z)
            if (i > 0) walls.push(a - 4, a - 3, a, a, a - 3, a + 1)
        }
        const a = i * 2
        if (i > 1 && i < end) indices.push(a - 2, a - 1, a, a, a - 1, a + 1)
    })
    // Fan each approach over the eight individual ring edges; no overlapping horizontal decks.
    function join(m, reverse) {
        const row = reverse ? end - 1 : 1,
            offset = reverse ? -1 : 1
        const center = vertices.length / 3
        vertices.push(...centers[row].toArray())
        const rim = [row * 2]
        for (let i = m.span; i >= -m.span; i--) {
            rim.push(vertices.length / 3)
            vertices.push(...edge(m, i * offset * m.side).toArray())
        }
        rim.push(row * 2 + 1)
        for (let i = 1; i < rim.length; i++)
            indices.push(center, reverse ? rim[i] : rim[i - 1], reverse ? rim[i - 1] : rim[i])
    }
    join(from, false)
    join(to, true)
    const route = {
        ...plan,
        from,
        to,
        centers,
        normals,
        sides,
        length,
        vertices: new Float32Array(vertices),
        indices: new Uint32Array(indices),
        wall: { vertices: new Float32Array(fence), indices: new Uint32Array(walls) },
        heightAt: SplineRoad.prototype.heightAt
    }
    return route
}
