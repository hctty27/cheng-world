import { closestRoute, junction } from './routes.ts'
import { landmarks, streamBed } from './landmarks.js'
import { entrance } from './town.ts'
import { sea, paving } from './materials.js'
import { harbor } from './harbor.js'
import * as T from 'three/webgpu'
import { HeightGrid } from '../../world/terrain/HeightGrid.ts'
import { nearest, strip } from './layout.ts'

const { sin, cos, hypot, PI } = Math
const { smoothstep, lerp } = T.MathUtils
const cream = 0xfff0cb,
    rust = 0xe45438,
    ink = 0x23435a,
    gold = 0xffb040

function island(x, z) {
    const oval = (u, v, w, h) => (1 - hypot((x - u) / w, (z - v) / h)) * Math.min(w, h)
    return (
        Math.max(
            oval(-106, 34, 137, 126),
            oval(190, 20, 68, 128),
            oval(-4, -80, 239, 102),
            oval(-30, 85, 76, 55),
            oval(147, 99, 32, 34)
        ) +
        3 * sin(x / 8) * cos(z / 10) +
        4 * sin(z / 17)
    )
}

export function terrain(road) {
    return new HeightGrid(-288, -288, 576, 192, (x, z) => {
        const { d, point } = nearest(road, x, z)
        const coast = island(x, z)
        const bay = z > 68 && x > 10 && x < 156
        const peaks =
            46 * Math.exp(-((x + 86) ** 2 + (z + 70) ** 2) / 1400) +
            48 * Math.exp(-((x - 3) ** 2 + (z + 62) ** 2) / 1600) +
            30 * Math.exp(-((x - 133) ** 2 + (z + 54) ** 2) / 1600)
        const ridge = 26 * smoothstep(-z, -4, 120) + peaks + 4 * cos(x / 12) * sin(z / 17)
        const natural = lerp(-6, 4 + ridge, smoothstep(coast, -14, 24))
        const edge = bay ? coast + 3 * sin(x / 5 + z / 6) : Math.max(coast, 20 - d)
        const high = Math.min(1, smoothstep(edge, -3, 22) + (bay ? 0 : 1 - smoothstep(d, 9, 18)))
        const shoulder = lerp(-5, point.y - 0.39, high)
        const y = lerp(shoulder, natural, smoothstep(d, 9, 37))
        // Ease the east end of the quay back into the beach outside the marina.
        if (x >= -138 && x <= -45 && z >= 24 && z <= 153) {
            if (x > -48 && z > 129) return lerp(3.54, y, smoothstep(z, 129, 153) * smoothstep(x, -48, -43))
            return 3.54
        }
        const ring = d < 10 ? Math.min(y, point.y - 0.38) : y
        const branch = closestRoute(road.routes, x, z)
        const wide =
            (branch.route.id === 'beach' && x > 254 && z > 40 && z < 104) ||
            (branch.route.id === 'garage' && x < -25 && z > 40 && z < 89)
        const margin = wide ? 16 : 8.7
        let ground = ring
        if (branch.d < margin + 11) {
            const base = branch.point.y - 0.79
            ground = lerp(base, ring, smoothstep(branch.d, margin, margin + 11))
            if (d < 10) ground = Math.min(ground, ring)
        }
        if (x > 170 && x < 255 && z > 122 && branch.d > 8)
            ground = Math.min(ground, lerp(ground, 1.15, smoothstep(branch.d, 8, 15)))
        if (x < -140 && x > -205 && z < -21 && z > -102) {
            const bed = streamBed(x, z)
            ground = lerp(Math.min(ground, 12.8), ground, smoothstep(bed, 0.94, 1.24))
        }
        // Cut a level terrace for the tents and blend its edges into the hillside.
        if (x >= -15 && x < 9 && z >= -66 && z <= -21) {
            const fringe = Math.max(0, -12 - x, x - 1, -59 - z, z + 30)
            ground = lerp(38.88, ground, smoothstep(fringe, 0, 6))
            if (branch.d < 8.5) ground = Math.min(ground, branch.point.y - 0.58)
        }
        return ground
    })
}

function surface(scene, data, color, flat = false) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(data.vertices, 3))
    g.setIndex(new T.BufferAttribute(data.indices, 1))
    g.computeVertexNormals()
    const material = new T.MeshLambertMaterial({ color, side: T.DoubleSide, flatShading: flat })
    const mesh = new T.Mesh(g, material)
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
}

function shadeGrid(mesh, paint) {
    const g = mesh.geometry,
        v = g.attributes.position,
        colors = []
    for (let i = 0; i < v.count; i++) {
        const c = paint(v.getX(i), v.getY(i), v.getZ(i))
        colors.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    mesh.material.vertexColors = true
}

// One instance buffer per shape, including street furniture, buildings and vegetation.
function kit(scene) {
    const sail = new T.BufferGeometry()
    sail.setAttribute(
        'position',
        new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0.04, 1, 0, 0, 0, 0, 0.04, 1, 0, 1, 0, 0], 3)
    )
    sail.computeVertexNormals()
    const shapes = {
        sail,
        box: new T.BoxGeometry(),
        rock: new T.IcosahedronGeometry(1, 0),
        cone: new T.ConeGeometry(1, 1, 7),
        pipe: new T.CylinderGeometry(1, 1, 1, 10),
        taper: new T.CylinderGeometry(0.67, 1, 1, 12),
        roof: new T.ConeGeometry(1, 1, 4, 1, false, PI / 4)
    }
    const batches = new Map(),
        dummy = new T.Object3D(),
        up = new T.Vector3(0, 1, 0)
    function add(shape, c, x, y, z, w, h, d, yaw = 0, rotation = null) {
        dummy.position.set(x, y, z)
        dummy.scale.set(w, h, d)
        if (rotation) dummy.quaternion.copy(rotation)
        else dummy.rotation.set(0, yaw, 0)
        dummy.updateMatrix()
        if (!batches.has(shape)) batches.set(shape, [])
        batches.get(shape).push([dummy.matrix.clone(), new T.Color(c)])
    }
    function beam(c, a, b, width, depth = width) {
        const v = new T.Vector3(...b).sub(new T.Vector3(...a))
        const len = v.length(),
            q = new T.Quaternion().setFromUnitVectors(up, v.normalize())
        add('box', c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, width, len, depth, 0, q)
    }
    return {
        add,
        beam,
        finish() {
            const mat = new T.MeshLambertMaterial({ flatShading: true })
            for (const [key, list] of batches) {
                const m = new T.InstancedMesh(shapes[key], mat, list.length)
                list.forEach(([matrix, color], i) => {
                    m.setMatrixAt(i, matrix)
                    m.setColorAt(i, color)
                })
                m.castShadow = true
                m.receiveShadow = true
                scene.add(m)
            }
        }
    }
}

export function landscape(scene, road) {
    const land = terrain(road)
    const { add, beam, finish } = kit(scene)
    const box = (...args) => add('box', ...args)
    let seed = 258
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const pick = (arr) => arr[Math.floor(rand() * arr.length)]
    const yAt = (x, z) => land.sample(x, z)
    scene.background = new T.Color(0xffe7be)
    scene.fog = new T.Fog(0xffefd7, 120, 530)
    scene.add(new T.HemisphereLight(0xfff8ec, 0x9cacbd, 1.85))
    const sun = new T.DirectionalLight(0xffedca, 2.18)
    sun.position.set(-280, 400, 230)
    sun.castShadow = true
    Object.assign(sun.shadow.camera, { left: -325, right: 325, top: 290, bottom: -290, near: 10, far: 975 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = 0.19
    sun.shadow.bias = -0.00016
    sun.shadow.mapSize.setScalar(2048)
    // The island and infrastructure do not move. Cache the sun pass.
    sun.shadow.autoUpdate = false
    sun.shadow.needsUpdate = true
    scene.add(sun)
    const sky = new T.Mesh(
        new T.SphereGeometry(1120, 36, 32),
        new T.MeshBasicMaterial({ side: T.BackSide, fog: false })
    )
    shadeGrid(sky, (_, y) => new T.Color(0xffedcf).lerp(new T.Color(0x419edb), smoothstep(y, -45, 355)))
    scene.add(sky)
    const water = sea(land)
    scene.add(water.mesh, paving(road))
    shadeGrid(surface(scene, land, 0xffffff, true), (x, y, z) => {
        if (y < 1.8 || (x > 173 && z > 125 && y < 5.5)) return new T.Color(0xffdf9b)
        const grass = new T.Color(0x99c962).lerp(new T.Color(0x328974), smoothstep(y, 6, 53))
        if (y > 52) grass.lerp(new T.Color(0x73877a), smoothstep(y, 52, 69))
        return grass.multiplyScalar(0.94 + 0.07 * sin(x / 7) * sin(z / 4))
    })
    // Break up the skyline with wooded headlands and sunlit cloud banks.
    for (let i = 0; i < 23; i++) {
        const a = (2 * PI * i) / 23,
            r = 395 + rand() * 95
        const x = r * cos(a),
            z = r * sin(a)
        const peak = 18 + rand() * 38
        for (let j = -1; j <= 1; j++) {
            const h = peak * (1 - Math.abs(j) * 0.42)
            add('rock', 0x648f8e, x + j * 31, -6, z, 46, h, 47, a)
            add('rock', 0x76a785, x + j * 31, h * 0.39 - 6, z, 31, h * 0.69, 37, a)
        }
        if (i % 3 === 1) continue
        const height = 46 + rand() * 49
        for (let j = -3; j <= 3; j++) {
            const h = 5 + rand() * 14 * (1 - Math.abs(j) / 4)
            add('rock', 0xfff9e8, x + j * 13, height + h * 0.52, z + j * 5, 22, h, 15, 0.4 * j)
        }
    }
    const line = (a, b, h, k, color, dashed) => surface(scene, strip(road, a, b, h, k, dashed), color)
    line(-0.09, 0.09, 0.035, 0.035, 0xffc954, true)
    for (const s of [-1, 1]) {
        line(s * 4.55, s * 4.72, 0.033, 0.033, cream)
        line(s * 5.49, s * 5.49, -1, 0.02, 0x8f9290)
        line(s * 5.19, s * 5.48, 0.12, 0.12, 0xe4ddca)
        line(s * 5.28, s * 5.28, 0.47, 0.68, 0xf3efe2)
        line(s * 5.28, s * 5.42, 0.68, 0.68, cream)
        for (let i = 0; i < road.centers.length; i += 3) {
            const p = road.centers[i].clone().addScaledVector(road.normals[i], s * 5.35)
            if (entrance(p.x, p.z, 1) || junction(road.routes, i, s) || junction(road.routes, i - 1, s)) continue
            box(ink, p.x, p.y + 0.35, p.z, 0.15, 0.74, 0.15)
            box(i % 9 === 0 ? gold : cream, p.x, p.y + 0.78, p.z, 0.18, 0.17, 0.18)
        }
    }
    // Two coral portals, fan stays and piers above the tidal channel.
    for (const x of [55, 119]) {
        for (const s of [-1, 1]) {
            const z = 114 + s * 5.85
            box(0xe7dbc2, x, 5, z, 3.3, 12, 2.5)
            box(rust, x, 23.5, z, 1.5, 26, 1.3)
            box(cream, x, 36.6, z, 1.65, 1, 1.5)
            for (const side of [-1, 1])
                for (let i = 1; i <= 6; i++) beam(cream, [x, 26 + i * 1.45, z], [x + side * i * 5.2, 11, z], 0.135)
        }
        for (const h of [20, 34]) box(rust, x, h, 114, 1.5, 1.4, 12)
        box(cream, x, 10, 114, 4, 1.28, 14)
    }
    // Chevron boards face approaching cars on the outside of tight bends.
    for (let i = 0; i < road.centers.length; i += 6) {
        const n = road.normals[i],
            next = road.normals[(i + 5) % road.normals.length]
        const turn = n.x * next.z - n.z * next.x
        if (Math.abs(turn) < 0.27) continue
        const side = -Math.sign(turn)
        if (junction(road.routes, i, side) || junction(road.routes, i - 1, side)) continue
        const p = road.centers[i].clone().addScaledVector(n, side * 5.93)
        const yaw = Math.atan2(n.x, n.z)
        box(ink, p.x, p.y + 0.77, p.z, 0.13, 1.8, 0.13)
        box(gold, p.x, p.y + 1.59, p.z, 0.13, 1.16, 1.8, yaw)
        for (const sign of [-1, 1]) {
            const stripe = (f, h) => [
                p.x + 0.08 * -n.z + f * n.x * side,
                p.y + 1.59 + h,
                p.z + 0.08 * n.x + f * n.z * side
            ]
            beam(ink, stripe(0.36, sign * 0.43), stripe(-0.34, 0), 0.17)
        }
    }
    // Streetlights and blue distance banners along the promenade.
    for (let x = -136; x <= -54; x += 16) {
        if (entrance(x, 107, 4)) continue
        const y = 4
        box(ink, x, y + 2.35, 106.8, 0.17, 5.6, 0.17)
        box(ink, x, y + 5.1, 107.52, 0.17, 0.17, 1.65)
        box(cream, x, y + 5, 108.3, 0.4, 0.2, 0.8)
        box(0x188ea3, x, y + 3.3, 106.18, 0.09, 2.3, 1.1)
        box(cream, x, y + 2.65, 106.18, 0.11, 0.17, 1.1)
        box(gold, x, y + 3.84, 106.18, 0.11, 0.5, 0.48)
        for (let side of [-1, 1]) {
            const z = side === 1 ? 121.6 : 105.6
            box(cream, x + 3, 3.86, z, 3, 0.62, 1.3)
            for (let j = -2; j <= 2; j++)
                add('rock', j % 2 ? 0xe26848 : 0xffc041, x + 3 + j * 0.54, 4.3, z, 0.46, 0.44, 0.45)
        }
    }

    const shadow = (x, y, z, w, d) => add('rock', 0x507d54, x, y + 0.08, z, w, 0.12, d)
    function palm(x, y, z, h) {
        shadow(x, y, z, h * 0.42, h * 0.32)
        beam(0x986448, [x, y - 0.6, z], [x + 0.65, y + h, z], 0.34)
        for (let j = 0; j < 8; j++) {
            const a = (j * PI) / 4,
                r = h * (0.38 + 0.14 * (j % 2))
            const end = [x + 0.65 + cos(a) * r, y + h + (j % 2 ? 0.5 : -0.6), z + sin(a) * r]
            const mid = [x + 0.65 + cos(a) * r * 0.5, y + h + 1, z + sin(a) * r * 0.5]
            const leaf = j % 2 ? 0x208566 : 0x64ae45
            beam(leaf, [x + 0.65, y + h, z], mid, 0.55, 0.3)
            beam(leaf, mid, end, 0.67, 0.22)
            beam(leaf, end, [end[0] + cos(a) * 0.6, end[1] - 0.85, end[2] + sin(a) * 0.6], 0.37, 0.15)
        }
    }
    for (let i = 0; i < 3600; i++) {
        const x = rand() * 520 - 260,
            z = rand() * 365 - 186,
            y = yAt(x, z)
        if (
            y < 0.5 ||
            (z > 19 && x > -146 && x < -38) ||
            (z > 78 && x > -157 && x < 0) ||
            (z > 52 && x > 219) ||
            nearest(road, x, z).d < 10 ||
            closestRoute(road.routes, x, z).d < 9 ||
            (x > -44 && x < 38 && z > 10 && z < 108) ||
            (x < -140 && x > -205 && z < -21 && z > -102 && streamBed(x, z) < 1.34) ||
            (x > -39 && x < 7 && z < -25 && z > -65) ||
            (x > 115 && x < 155 && z < -17 && z > -65) ||
            (x > 162 && z > 115) ||
            hypot(x + 5, z + 67) < 21
        )
            continue
        const h = 3 + rand() * 7
        if (y < 2.4 || y > 54 || rand() < 0.16) {
            add(
                'rock',
                pick([0x8d9686, 0x789486, 0xc9bd97]),
                x,
                y - 0.5,
                z,
                h * 0.51,
                h * 0.5,
                h * 0.44,
                rand() * 3
            )
        } else if (z > 42 && y < 10 && rand() < 0.4) palm(x, y, z, h)
        else {
            shadow(x, y, z, h * 0.33, h * 0.24)
            box(0x73583c, x, y + h * 0.12, z, 0.45, h * 0.6, 0.45)
            if (y < 28 && rand() < 0.34) {
                add('rock', 0x318467, x, y + h * 0.59, z, h * 0.41, h * 0.39, h * 0.4)
                add(
                    'rock',
                    pick([0x94bd4a, 0x58a851, 0x6cb961]),
                    x + h * 0.1,
                    y + h * 0.78,
                    z,
                    h * 0.34,
                    h * 0.35,
                    h * 0.33
                )
                continue
            }
            const tone = pick([0x1e6859, 0x238462, 0x469555, 0x366f56, 0x75a642])
            add('cone', tone, x, y + h * 0.53, z, h * 0.32, h * 0.75, h * 0.32)
            add('cone', tone, x, y + h * 0.85, z, h * 0.24, h * 0.65, h * 0.24)
        }
    }
    // Separate roadside planting from the forest, leaving the deck and junction sight lines clear.
    for (let i = 0; i < road.centers.length; i += 2) {
        const center = road.centers[i],
            n = road.normals[i]
        if (center.z > 19 && center.x > -152 && center.x < 165) continue
        const side = rand() < 0.5 ? -1 : 1
        const offset = side * (6.9 + rand() * 1.5)
        const x = center.x + n.x * offset,
            z = center.z + n.z * offset,
            y = yAt(x, z)
        if (
            y === undefined ||
            Math.abs(y - center.y) > 1.2 ||
            nearest(road, x, z).d < 6.4 ||
            closestRoute(road.routes, x, z).d < 7
        )
            continue
        const h = 0.4 + rand() * 0.74
        add('rock', pick([0x5f9f47, 0x318162, 0x84b447]), x, y + 0.12, z, 1.1, h, 0.93, rand() * 3)
        if (i % 6 === 0) {
            const tone = pick([0xffd64c, 0xff7754, 0xfff1cf, 0xe285b3])
            for (let j = -1; j <= 1; j++)
                add(
                    'rock',
                    tone,
                    x + j * n.z * 0.39,
                    y + h + 0.1 - Math.abs(j) * 0.14,
                    z - j * n.x * 0.39,
                    0.21,
                    0.21,
                    0.22
                )
        } else {
            add('rock', 0xa1c653, x + 0.41, y + 0.29, z + 0.3, 0.66, h * 0.8, 0.74)
        }
    }
    // Terracotta roofs, shop awnings, a marina and a palm-lined seafront.
    for (let j = 0; j < 11; j++) {
        const x = -141 + j * 9
        if (entrance(x, 114, 5)) continue
        const h = 5 + Math.floor(rand() * 4) * 2.8
        const wall = pick([0xffcd8b, 0xfff2da, 0xf28b6c, 0x79bdc0]),
            roof = pick([rust, 0xd97043, 0x3b7181])
        box(wall, x, 3.3 + h / 2, 97, 8, h, 11)
        add('roof', roof, x, 4.2 + h, 97, 6.5, 2.2, 8.6)
        box(ink, x, 5, 102.55, 6, 3, 0.2)
        box(cream, x, 6.7, 102.65, 8, 0.24, 0.26)
        box(cream, x, 7.76, 102.72, 8, 0.18, 0.45)
        for (const dx of [-2.6, 0, 2.6]) box(cream, x + dx, 5, 102.7, 0.14, 3, 0.15)
        box(0xf4ce99, x, 3.59, 104, 9, 0.15, 4)
        box(roof, x + 2.7, 5.2, 102.7, 0.38, 0.95, 0.22)
        for (let f = 0; f < h - 4; f += 2.8)
            for (let col = -1; col <= 1; col++) box(ink, x + col * 2, 8.6 + f, 102.56, 1.1, 1.45, 0.15)
        for (let k = -4; k <= 4; k++) box(k % 2 ? cream : roof, x + k * 0.81, 6.85, 103.25, 0.82, 0.27, 1.65)
        // Upper side windows facing the junctions.
        for (const sign of [-1, 1]) {
            const u = x + sign * 4.05
            for (const v of [94, 97, 100]) {
                box(cream, u, 6.1, v, 0.19, 2.61, 1.95)
                box(ink, u + sign * 0.11, 6.1, v, 0.12, 2.26, 1.62)
                box(cream, u + sign * 0.2, 6.1, v, 0.08, 2.26, 0.09)
                box(roof, u + sign * 0.23, 7.42, v, 0.63, 0.22, 2.19)
                box(0x508755, u + sign * 0.26, 5, v, 0.52, 0.54, 2.04)
            }
        }
        palm(x, 3.5, 123, 6 + rand() * 3)
        if (j % 2 === 0) palm(x, 3.5, 106, 6 + rand() * 2)
    }
    // Quayside flower beds and sunshades, outside both turning lanes.
    for (const x of [-128, -102, -91, -80, -54]) {
        for (const z of [106, 121.8]) {
            box(0xf3cd93, x, 3.92, z, 4.6, 0.78, 1.38)
            for (let j = -3; j <= 3; j++) {
                const u = x + j * 0.6
                add('rock', j % 2 ? 0x3c9469 : 0x69a64a, u, 4.33, z, 0.64, 0.55, 0.67)
                add('rock', j % 2 ? 0xffbd3f : 0xf2614b, u, 4.75, z, 0.39, 0.33, 0.38)
            }
        }
    }
    for (const x of [-130, -100, -89, -78, -53]) {
        box(ink, x, 5.68, 125, 0.12, 4.1, 0.12)
        add('cone', x % 2 ? 0x1e8997 : rust, x, 7.64, 125, 2.5, 1.24, 2.5)
        add('pipe', cream, x, 7.01, 125, 2.5, 0.17, 2.5)
        add('pipe', 0xb87449, x, 4.79, 125, 1.1, 0.17, 1.1)
        for (const s of [-1, 1]) {
            box(ink, x + s * 1.55, 4, 125, 0.22, 0.91, 0.22)
            box(cream, x + s * 1.55, 4.45, 125, 0.75, 0.17, 0.8)
        }
    }
    // Keep the facade instances in their own bounds, so a view toward the hills can cull them together.
    const town = kit(scene)
    harbor(scene, town.add, town.beam, palm)
    town.finish()
    for (const x of [-124, -84, -44]) {
        box(0xb67e57, x, 3.35, 169, 4, 0.6, 31)
        for (let j = 0; j < 10; j++)
            for (const s of [-1, 1]) box(0x845138, x + s * 1.9, 1, 155 + j * 3.2, 0.43, 5, 0.43)
    }
    const berths = []
    for (let i = 0; i < 36; i++) {
        const x = rand() * 420 - 210,
            z = rand() * 96 + 164
        if ([-124, -84, -44].some((u) => Math.abs(u - x) < 7)) continue
        if (berths.some(([a, b]) => hypot(a - x, b - z) < 12) || yAt(x, z) > -1) continue
        berths.push([x, z])
        const h = 7 + rand() * 9
        add('rock', cream, x, 0.45, z, 4.6, 1.1, 1.6)
        box(ink, x, h / 2, z, 0.14, h, 0.14)
        box(rust, x, 1.1, z, 6.4, 0.23, 1.7)
        add('sail', pick([cream, 0xf57c43, 0xffd754]), x - 0.15, 1.82, z, 4, h - 2, 1, PI)
        add('sail', cream, x + 0.23, 1.89, z, 3.12, h - 3.6, 1)
        add('sail', rust, x, h - 0.4, z, 1.5, 0.76, 1)
    }
    // A striped lighthouse on the cape.
    const lx = 235,
        lz = 71
    add('pipe', 0xc4ab85, lx, 3, lz, 10, 8, 10)
    for (let i = 0; i < 5; i++)
        add('pipe', i % 2 ? rust : cream, lx, 9 + i * 4, lz, 4.2 - i * 0.35, 4, 4.2 - i * 0.35)
    add('pipe', ink, lx, 27, lz, 4, 0.9, 4)
    add('pipe', gold, lx, 29, lz, 2.5, 3.3, 2.5)
    for (let j = 0; j < 12; j++) {
        const a = (j * PI) / 6,
            b = ((j + 1) * PI) / 6
        box(ink, lx + cos(a) * 3.82, 28.05, lz + sin(a) * 3.82, 0.13, 1.3, 0.13)
        beam(
            ink,
            [lx + cos(a) * 3.82, 28.7, lz + sin(a) * 3.82],
            [lx + cos(b) * 3.82, 28.7, lz + sin(b) * 3.82],
            0.13
        )
        if (j % 2 === 0) box(ink, lx + cos(a) * 2.4, 29, lz + sin(a) * 2.4, 0.17, 3.2, 0.17)
    }
    add('cone', rust, lx, 32, lz, 3.75, 3, 3.75)
    box(cream, lx, 34, lz, 0.23, 4, 0.23)
    const excursions = kit(scene)
    landmarks(scene, road, excursions.add, excursions.beam, palm, yAt)
    excursions.finish()
    const rotors = []
    for (const [x, z] of [
        [-18, -142],
        [10, -142],
        [-5, -67]
    ]) {
        const y = yAt(x, z)
        add('taper', cream, x, y + 13, z, 1.18, 29, 1.18)
        const hub = new T.Group()
        hub.position.set(x, y + 27, z + 1.4)
        scene.add(hub)
        for (let i = 0; i < 3; i++) {
            const blade = new T.Mesh(new T.BoxGeometry(1.05, 13, 0.45), new T.MeshLambertMaterial({ color: cream }))
            blade.rotation.z = (i * PI * 2) / 3
            blade.translateY(6.5)
            hub.add(blade)
        }
        rotors.push(hub)
    }
    finish()
    return (time) => {
        water.update(time)
        rotors.forEach((r, i) => (r.rotation.z = time * 0.42 + i))
    }
}
