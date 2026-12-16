import * as T from 'three/webgpu'
import { attribute, color, mix, positionWorld, sin, smoothstep, texture, uniform, vec2 } from 'three/tsl'
import { streets, townY, marina } from './town.ts'

// Tileable value noise. Keep both tiles deterministic across reloads and devices.
function tile(size, layers) {
    let seed = 719
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    const field = new Float32Array(size * size)
    for (const [cells, weight] of layers) {
        if (cells === size) {
            for (let i = 0; i < field.length; i++) field[i] += weight * (random() - 0.5)
            continue
        }
        const samples = new Float32Array(cells * cells)
        for (let i = 0; i < samples.length; i++) samples[i] = random() - 0.5
        const step = (t) => t * t * (3 - 2 * t)
        const { lerp } = T.MathUtils
        for (let j = 0; j < size; j++) {
            const y = (j * cells) / size,
                row = Math.floor(y),
                v = step(y - row)
            const r = row * cells,
                s = ((row + 1) % cells) * cells
            for (let i = 0; i < size; i++) {
                const x = (i * cells) / size,
                    a = Math.floor(x),
                    b = (a + 1) % cells,
                    u = step(x - a)
                field[j * size + i] +=
                    weight *
                    lerp(lerp(samples[r + a], samples[r + b], u), lerp(samples[s + a], samples[s + b], u), v)
            }
        }
    }
    const bytes = new Uint8ClampedArray(size * size * 4)
    for (let i = 0; i < field.length; i++) {
        const v = 128 + field[i]
        bytes[4 * i] = bytes[4 * i + 1] = bytes[4 * i + 2] = v
        bytes[4 * i + 3] = 255
    }
    const map = new T.DataTexture(new Uint8Array(bytes.buffer), size, size)
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.magFilter = T.LinearFilter
    map.minFilter = T.LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.needsUpdate = true
    return map
}

// Lay out the same asphalt in world space across the bends and all four street mouths.
// World units are independent of the number of vertices in a road segment.
export function paving(road) {
    const vertices = Array.from(road.vertices),
        indices = Array.from(road.indices)
    const colors = []
    const asphalt = new T.Color(0x59687b),
        concrete = new T.Color(0x879092)
    for (let i = 0; i < vertices.length / 3; i++) colors.push(asphalt.r, asphalt.g, asphalt.b)
    for (const rect of streets) {
        const [x, z, u, v] = rect,
            i = vertices.length / 3
        vertices.push(x, townY, z, x, townY, v, u, townY, v, u, townY, z)
        indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
        const c = rect === marina ? concrete : asphalt
        for (let j = 0; j < 4; j++) colors.push(c.r, c.g, c.b)
    }
    for (const route of road.routes) {
        const offset = vertices.length / 3
        vertices.push(...route.vertices)
        for (const i of route.indices) indices.push(i + offset)
        const c = route.id === 'brook' ? new T.Color(0x907867) : asphalt
        for (let j = 0; j < route.vertices.length / 3; j++) colors.push(c.r, c.g, c.b)
    }
    const uv = []
    for (let i = 0; i < vertices.length; i += 3) uv.push(vertices[i] / 13, vertices[i + 2] / 13)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(indices)
    g.computeVertexNormals()
    const map = tile(512, [
        [4, 15],
        [16, 15],
        [64, 24],
        [256, 33],
        [512, 78]
    ])
    map.anisotropy = 4
    const mesh = new T.Mesh(g, new T.MeshLambertMaterial({ map, vertexColors: true }))
    mesh.receiveShadow = true
    return mesh
}

export function sea(land) {
    // Reuse the same triangles as the land, so every interpolated depth follows its exact shore.
    const pos = land.vertices.slice(),
        depth = new Float32Array(pos.length / 3)
    for (let i = 0; i < depth.length; i++) {
        const k = 3 * i
        depth[i] = -pos[k + 1]
        pos[k + 1] = 0
        // Stretch only the submerged outermost cells to the horizon.
        if (Math.abs(pos[k]) === land.size / 2) pos[k] *= 3
        if (Math.abs(pos[k + 2]) === land.size / 2) pos[k + 2] *= 3
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('seaDepth', new T.BufferAttribute(depth, 1))
    g.setIndex(new T.BufferAttribute(land.indices, 1))
    g.computeVertexNormals()
    const material = new T.MeshLambertNodeMaterial()
    const time = uniform(0),
        d = attribute('seaDepth', 'float')
    const p = positionWorld.xz
    // Store the texture on the material so releaseAssets owns it even with a custom colorNode.
    material.map = tile(128, [
        [8, 142],
        [16, 72],
        [32, 46],
        [64, 23]
    ])
    const swell = texture(material.map, p.mul(vec2(0.025, 0.063)).add(vec2(0.02, -0.041).mul(time))).r
    const ripple = texture(
        material.map,
        vec2(p.x.add(p.y.mul(0.34)), p.y.sub(p.x.mul(0.16)))
            .mul(vec2(0.078, 0.19))
            .add(vec2(-0.034, 0.07).mul(time))
    ).r
    const wave = swell.mul(0.55).add(ripple.mul(0.45))
    const outer = smoothstep(22, 128, p.length().sub(160).add(swell.mul(26)))
    const depthColor = mix(color(0x81efd9), color(0x18b7b7), smoothstep(0.2, 6, d))
    const base = mix(depthColor, color(0x166e9b), outer).mul(wave.mul(0.55).add(0.71))
    const tide = sin(time.mul(1.42).add(swell.mul(4)))
        .mul(0.24)
        .add(0.58)
    const foam = smoothstep(0, 0.23, tide.add(ripple.sub(0.5).mul(1.5)).sub(d))
    const sparkle = smoothstep(0.66, 0.79, wave)
    material.colorNode = mix(base, color(0xecfff4), foam.mul(0.88)).add(sparkle.mul(0.73))
    const mesh = new T.Mesh(g, material)
    mesh.receiveShadow = true
    return {
        mesh,
        update(seconds) {
            time.value = seconds
        }
    }
}
