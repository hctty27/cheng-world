import { CatmullRomCurve3, Vector3 } from 'three/webgpu'

// Build one closed ribbon for rendering, level queries and Rapier.
export class SplineRoad {
    constructor(points, width, spacing = 2) {
        if (points.length < 4 || !points.every(p => p.length === 3 && p.every(Number.isFinite)) ||
            ![width, spacing].every(n => Number.isFinite(n) && n > 0))
            throw new RangeError('Invalid spline')
        const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)), true, 'centripetal')
        curve.arcLengthDivisions = points.length * 64
        this.length = curve.getLength()
        const count = Math.ceil(this.length / spacing)
        if (count < 4 || count > 100000) throw new RangeError('Invalid road resolution')
        this.centers = curve.getSpacedPoints(count).slice(0, count)
        this.vertices = new Float32Array(count * 6)
        this.indices = new Uint32Array(count * 6)
        this.normals = this.centers.map((point, i) => {
            const t = curve.getTangentAt(i / count)
            const side = new Vector3(-t.z, 0, t.x).normalize()
            if (side.lengthSq() < 0.99) throw new Error('Vertical road segment')
            point.clone().addScaledVector(side, -width / 2).toArray(this.vertices, 6 * i)
            point.clone().addScaledVector(side, width / 2).toArray(this.vertices, 6 * i + 3)
            const a = 2 * i, b = 2 * ((i + 1) % count)
            this.indices.set([a, a + 1, b, b, a + 1, b + 1], i * 6)
            return side
        })
    }

    // At crossings, ignore decks above the chassis and pick the highest remaining triangle.
    heightAt({x, y, z}) {
        let best
        const v = this.vertices, indices = this.indices
        for (let i = 0; i < indices.length; i += 3) {
            const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2]
            const ux = v[b] - v[a], uz = v[b+2] - v[a+2], vx = v[c] - v[a], vz = v[c+2] - v[a+2]
            const det = ux * vz - uz * vx
            if (Math.abs(det) < 1e-8) continue
            const dx = x - v[a], dz = z - v[a+2]
            const s = (dx * vz - dz * vx) / det, t = (dz * ux - dx * uz) / det
            if (s < -1e-6 || t < -1e-6 || s + t > 1.000001) continue
            const h = v[a+1] + s * (v[b+1] - v[a+1]) + t * (v[c+1] - v[a+1])
            if (h <= y + 0.05 && (best === undefined || h > best)) best = h
        }
        return best
    }
}
