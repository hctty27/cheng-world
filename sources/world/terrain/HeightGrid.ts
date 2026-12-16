/** Row-major grid. Height queries follow the same diagonal as the collision mesh. */
export class HeightGrid {
    readonly vertices: Float32Array
    readonly indices: Uint32Array
    readonly x: number
    readonly z: number
    readonly size: number
    readonly cells: number

    constructor(x: number, z: number, size: number, cells: number, height: (x: number, z: number) => number) {
        if (![x, z, size].every(Number.isFinite) || size <= 0 || !Number.isInteger(cells) || cells < 1 || cells > 1024)
            throw new RangeError('Invalid terrain grid')
        this.x = x
        this.z = z
        this.size = size
        this.cells = cells
        const stride = cells + 1
        this.vertices = new Float32Array(stride * stride * 3)
        this.indices = new Uint32Array(cells * cells * 6)
        for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) {
            const a = j * stride + i
            const u = x + size * i / cells, v = z + size * j / cells
            const y = height(u, v)
            if (!Number.isFinite(y)) throw new RangeError('Invalid terrain height')
            this.vertices.set([u, y, v], a * 3)
            if (i < cells && j < cells) {
                const b = a + stride
                this.indices.set([a, b, a + 1, a + 1, b, b + 1], (j * cells + i) * 6)
            }
        }
    }

    sample(x: number, z: number): number | undefined {
        const u = (x - this.x) / this.size * this.cells, v = (z - this.z) / this.size * this.cells
        if (!(u >= 0 && v >= 0 && u <= this.cells && v <= this.cells)) return
        const i = Math.min(this.cells - 1, Math.floor(u)), j = Math.min(this.cells - 1, Math.floor(v))
        const a = 3 * (j * (this.cells + 1) + i) + 1, b = a + 3 * (this.cells + 1)
        const s = u - i, t = v - j, h = this.vertices
        return s + t <= 1
            ? h[a] * (1 - s - t) + h[a + 3] * s + h[b] * t
            : h[b + 3] * (s + t - 1) + h[b] * (1 - s) + h[a + 3] * (1 - t)
    }
}
