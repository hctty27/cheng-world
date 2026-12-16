export type Detail = 'near' | 'far'
interface Chunk {
    dispose(): void
}

export class ChunkStream<T extends Chunk> {
    private readonly tiles = new Map<string, { detail: Detail, tile: T }>()
    private readonly build: (x: number, z: number, detail: Detail) => T
    readonly size: number
    private last = ''

    constructor(size: number, build: (x: number, z: number, detail: Detail) => T) {
        if (!Number.isFinite(size) || size <= 0) throw new RangeError('Invalid chunk size')
        this.size = size
        this.build = build
    }

    get count() { return this.tiles.size }

    at(x: number, z: number) {
        return this.tiles.get(Math.floor(x / this.size) + ':' + Math.floor(z / this.size))?.tile
    }

    update(x: number, z: number, vx = 0, vz = 0) {
        if (![x, z, vx, vz].every(Number.isFinite)) throw new RangeError('Invalid chunk position')
        const cx = Math.floor(x / this.size), cz = Math.floor(z / this.size)
        const ahead = (v: number) => Math.abs(v) > this.size / 4 ? Math.sign(v) : 0
        const dx = ahead(vx), dz = ahead(vz)
        const signature = [cx, cz, dx, dz].join(':')
        if (signature === this.last) return

        // Always keep the current 3x3 collision area. Extend ahead by one tile at speed.
        const wanted = new Map<string, Detail>()
        const ring = (radius: number, detail: Detail, shiftX = 0, shiftZ = 0) => {
            for (let i = -radius; i <= radius; i++) for (let j = -radius; j <= radius; j++) {
                const key = (cx + i + shiftX) + ':' + (cz + j + shiftZ)
                if (!wanted.has(key)) wanted.set(key, detail)
            }
        }
        ring(1, 'near')
        if (dx || dz) ring(1, 'near', dx, dz)
        ring(3, 'far')

        const staged = new Map<string, { detail: Detail, tile: T }>()
        try {
            for (const [key, detail] of wanted) {
                if (this.tiles.get(key)?.detail === detail) continue
                const [i, j] = key.split(':').map(Number)
                staged.set(key, { detail, tile: this.build(i, j, detail) })
            }
        } catch (error) {
            for (const entry of staged.values()) entry.tile.dispose()
            throw error
        }
        for (const [key, entry] of this.tiles) {
            if (!wanted.has(key) || staged.has(key)) {
                entry.tile.dispose()
                this.tiles.delete(key)
            }
        }
        for (const [key, entry] of staged) this.tiles.set(key, entry)
        this.last = signature
    }

    dispose() {
        for (const entry of this.tiles.values()) entry.tile.dispose()
        this.tiles.clear()
        this.last = ''
    }
}
