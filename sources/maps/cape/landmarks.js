import * as T from 'three/webgpu'
import { bays } from './routes.ts'

const chalk = 0xffedcc,
    navy = 0x214455,
    orange = 0xf17639,
    mint = 0x4cb69b,
    amber = 0xffbe44,
    wood = 0x975939

export function streamBed(x, z) {
    return Math.min(
        Math.hypot((x + 177) / 17, (z + 78) / 15),
        Math.hypot((x + 173 + 3 * Math.sin(z * 0.16)) / 7, (z + 56) / 31)
    )
}

export function landmarks(scene, road, add, beam, palm, yAt) {
    const box = (...args) => add('box', ...args)
    const signMaps = new Map()
    function sign(text, x, y, z, yaw, w = 6, h = 1.7) {
        if (!signMaps.has(text)) {
            const canvas = document.createElement('canvas')
            canvas.width = 512
            canvas.height = 128
            const ctx = canvas.getContext('2d')
            ctx.fillStyle = '#165461'
            ctx.fillRect(0, 0, 512, 128)
            ctx.fillStyle = ctx.strokeStyle = '#fff2cc'
            ctx.lineWidth = 5
            ctx.strokeRect(7, 7, 498, 114)
            ctx.font = 'bold 71px sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(text, 256, 65, 460)
            const map = new T.CanvasTexture(canvas)
            map.colorSpace = T.SRGBColorSpace
            signMaps.set(text, new T.MeshBasicMaterial({ map }))
        }
        const board = new T.Mesh(new T.PlaneGeometry(w, h), signMaps.get(text))
        board.position.set(x, y, z)
        board.rotation.y = yaw
        scene.add(board)
    }

    for (const r of road.routes) {
        const timber = r.id === 'brook'
        for (const [i, p] of r.centers.entries()) {
            if (i === 0) continue
            const prev = r.centers[i - 1]
            const onBridge = timber && p.x >= -184 && p.x <= -160 && p.z > -51
            if (onBridge) {
                for (const f of [0, 0.5]) {
                    const q = prev.clone().lerp(p, f)
                    const n = r.normals[i]
                    const shift = n.clone().multiplyScalar(4.92)
                    beam(
                        i % 2 ? 0xc58a51 : 0xb87a49,
                        q.clone().add(shift).toArray(),
                        q.clone().sub(shift).toArray(),
                        0.12,
                        0.7
                    )
                }
            } else if (i % 6 < 3 && i > 4 && i < r.centers.length - 3) {
                beam(amber, [prev.x, prev.y + 0.032, prev.z], [p.x, p.y + 0.032, p.z], 0.108)
            }
            for (const side of r.sides) {
                const a = side[i - 1],
                    b = side[i]
                const rail = timber ? wood : chalk
                const segment = (c, h, w) => beam(c, [a.x, a.y + h, a.z], [b.x, b.y + h, b.z], w)
                segment(timber ? wood : 0x818984, -0.23, 0.54)
                segment(rail, 0.72, 0.16)
                if (i % 3 === 1 || i === r.centers.length - 1) {
                    box(timber ? wood : navy, b.x, b.y + 0.34, b.z, 0.18, 0.94, 0.18)
                    box(amber, b.x, b.y + 0.88, b.z, 0.21, 0.16, 0.21)
                    if (onBridge) box(wood, b.x, (13 + b.y) / 2, b.z, 0.55, b.y - 12, 0.55)
                }
            }
        }
        for (const mouth of [r.from, r.to]) {
            const { index, side, span } = mouth
            const j = index - span - 3,
                n = road.normals[j]
            const p = road.centers[j].clone().addScaledVector(n, side * 6.05)
            const yaw = Math.atan2(-n.z, n.x)
            box(navy, p.x, p.y + 2.72, p.z, 0.16, 6.4, 0.16)
            const q = p.clone().addScaledVector(n, -side * 1.86)
            box(navy, q.x, p.y + 5.52, q.z, 5.25, 1.41, 0.17, yaw)
            sign(
                side > 0 ? r.name + ' →' : '← ' + r.name,
                q.x - 0.1 * n.z,
                p.y + 5.52,
                q.z + 0.1 * n.x,
                yaw,
                5.2,
                1.36
            )
            sign(
                side > 0 ? '← ' + r.name : r.name + ' →',
                q.x + 0.1 * n.z,
                p.y + 5.52,
                q.z - 0.1 * n.x,
                yaw + Math.PI,
                5.2,
                1.36
            )
        }
    }

    // The tunnel follows the grade. Side cuts support the grass-covered slab above the lane.
    const tunnel = road.routes.find((r) => r.id === 'tunnel')
    const entrance = tunnel.centers.findIndex((p) => p.z <= -22)
    const exit = tunnel.centers.findIndex((p) => p.z <= -58)
    for (let i = entrance; i <= exit; i++) {
        const p = tunnel.centers[i]
        for (const s of [-1, 1]) {
            box(0x546374, p.x + 5.8 * s, p.y + 2.9, p.z, 1.55, 7.7, 1.69)
            if (i > entrance) {
                const prev = tunnel.centers[i - 1]
                beam(
                    amber,
                    [prev.x + 4.84 * s, prev.y + 1.42, prev.z],
                    [p.x + 4.84 * s, p.y + 1.42, p.z],
                    0.15,
                    0.26
                )
            }
            if (i % 4 === 0) {
                box(chalk, p.x + 4.93 * s, p.y + 3.4, p.z, 0.22, 6.65, 0.27)
                box(0xfff9dc, p.x + 3.5 * s, p.y + 6.18, p.z, 0.42, 0.22, 1.62)
            }
        }
        box(0x45576b, p.x, p.y + 6.87, p.z, 13, 1, 1.69)
        if (i > entrance + 1 && i < exit - 1) {
            const h = Math.sin(((i - entrance - 1) * Math.PI) / (exit - entrance - 2))
            add('rock', 0x738477, p.x, p.y + 8.1 + h * 4, p.z, 12, 3.1 + 4 * h, 2.65)
            add('rock', 0x588c52, p.x, p.y + 10 + h * 7, p.z, 10, 2.9 + 3 * h, 3)
            if (i % 3 === 0) {
                for (const side of [-1, 1]) {
                    add('rock', 0x738477, p.x + side * 12, p.y + 2, p.z, 6.7, 7 + 6 * h, 6)
                    add('rock', 0x63964c, p.x + side * 12, p.y + 6 + h * 5, p.z, 6.3, 4 + h, 5)
                }
                if (i % 2 === 0) add('cone', 0x2e7559, p.x + 4, p.y + 14 + h * 10, p.z, 2.9, 9, 2.9)
            }
        }
        if (i === entrance || i === exit) {
            const s = i === entrance ? 1 : -1
            box(0xb3b39d, p.x, p.y + 7.91, p.z, 16, 3, 2.1)
            for (const side of [-1, 1]) box(0xaea993, p.x + side * 6.54, p.y + 3, p.z, 2.7, 7.1, 2.1)
            sign('穿山隧道', p.x, p.y + 7.87, p.z + s * 1.09, s === 1 ? 0 : Math.PI)
        }
    }

    // A residential podium over a recessed garage, with a ramp at either end.
    for (const x of [-39.9, -19.85]) {
        box(0x657582, x, 5, 63.5, 1.2, 7, 42)
        box(mint, x + (x < -30 ? 0.64 : -0.64), 3.6, 63.5, 0.15, 0.54, 42)
    }
    box(0x899196, -29.9, 8.75, 63.5, 21.4, 1.36, 42)
    box(0x7bb968, -29.9, 9.6, 63.5, 21.5, 0.42, 42)
    for (const z of [43, 51, 59, 67, 75, 84]) {
        box(navy, -30, 7.92, z, 20, 0.41, 0.43)
        for (const x of [-35, -24]) box(0xfff6c9, x, 7.67, z, 4.8, 0.16, 0.59)
    }
    for (const s of [-1, 1]) sign('P  海湾车库', -26, 8.84, 63.5 + s * 21.08, s === 1 ? 0 : Math.PI, 8.1, 1.69)
    function house(x, y, z, c, roof) {
        box(c, x, y + 3.65, z, 10, 10, 9)
        add('roof', roof, x, y + 10.2, z, 8.7, 3.7, 7.8)
        box(wood, x + 2.8, y + 10, z + 1, 1.15, 4.4, 1.3)
        for (const s of [-1, 1]) {
            for (const j of [-3, 0, 3]) {
                for (const h of [2.4, 6.27]) {
                    box(navy, x + j, y + h, z + s * 4.53, 1.57, 2.1, 0.19)
                    box(chalk, x + j, y + h - 1, z + s * 4.74, 1.94, 0.18, 0.59)
                }
                box(navy, x + s * 5.03, y + 5.61, z + j, 0.19, 2.52, 1.63)
            }
            box(roof, x, y + 4.44, z + s * 4.68, 10.25, 0.27, 0.8)
        }
    }
    for (const z of [51, 64, 77]) house(-30, 9.7, z, z === 64 ? 0x77b7ab : 0xf5ca89, z === 64 ? navy : 0xbd583c)
    for (const z of [38, 53]) {
        box(0x8bb861, 4, 3.2, z, 18, 7.6, 15)
        house(4, 7, z, z === 38 ? 0xf9956b : chalk, 0x46778a)
        palm(11, 7, z + 3, 6)
    }
    for (const b of bays) {
        for (const s of [-1, 1]) box(chalk, b.x, b.y + 0.047, b.z + s * 2.42, 7.1, 0.069, 0.128)
        const back = b.x + (b.x > 0 ? 3.45 : -3.45)
        box(chalk, back, b.y + 0.047, b.z, 0.13, 0.07, 4.9)
        box(amber, back + (b.x > 0 ? -0.44 : 0.44), b.y + 0.12, b.z, 0.39, 0.22, 2.32)
    }

    // Cliff-top walking deck beyond the parking barrier, with a view of the lighthouse.
    box(wood, 271, 7.62, 72, 7, 0.6, 35)
    for (let i = 0; i < 16; i++) {
        const z = 56 + i * 2.15
        box(navy, 274.1, 4.41, z, 0.26, 9, 0.28)
        box(0xc48c59, 271, 7.97, z, 6.7, 0.13, 2.1)
    }
    box(chalk, 274.1, 8.9, 72, 0.19, 0.18, 34)
    for (const z of [59, 70, 81]) box(wood, 271, 8.58, z, 1, 0.56, 4)
    sign('白帆观景台', 269, 11, 72, -Math.PI / 2, 7, 1.8)
    box(navy, 269, 9.15, 72, 0.21, 3.24, 0.21)
    for (const [x, z] of [
        [190, 157],
        [201, 161],
        [211, 158],
        [224, 154],
        [235, 147]
    ]) {
        const y = yAt(x, z)
        if (y < 0) continue
        box(wood, x, y + 1.63, z, 0.13, 3.4, 0.13)
        add('cone', x % 2 ? orange : mint, x, y + 3.31, z, 2.65, 1.61, 2.65)
        box(chalk, x + 1, y + 0.22, z, 1.4, 0.22, 3.6)
    }
    // Camp on level grass beside the wind farm.
    box(0x87b756, -5, 36.4, -44, 12, 5.6, 30)
    for (const z of [-34, -45, -54]) {
        add('cone', z === -45 ? orange : amber, -5, 41.4, z, 4.28, 4.6, 4.28)
        add('cone', navy, -7.21, 40.48, z, 1.83, 2.85, 1.8)
        box(wood, -10, 39.55, z, 1.1, 0.62, 3.62)
    }
    for (const z of [-59, -28]) box(navy, -10.6, 41.5, z, 0.19, 5, 0.19)
    beam(navy, [-10.6, 43.84, -59], [-10.6, 43.84, -28], 0.09)
    for (let i = 0; i < 14; i++) add('rock', i % 2 ? amber : chalk, -10.6, 43.59, -58 + 2.2 * i, 0.32, 0.32, 0.32)

    // A shallow lake joined to the stream under the timber bridge.
    const water = new T.Mesh(new T.CircleGeometry(1, 48), new T.MeshLambertMaterial({ color: 0x39bbbc }))
    water.rotation.x = -Math.PI / 2
    water.position.set(-177, 14.28, -78)
    water.scale.set(18.2, 16.2, 1)
    scene.add(water)
    for (let z = -78; z <= -28; z += 1) {
        const x = -173 - 3 * Math.sin(z * 0.16)
        const w = 14.9 * Math.sqrt(1 - ((z + 56) / 31) ** 2)
        box(0x3ab2b9, x, 14.03, z, w, 0.4, 1.2)
        if (z % 4 === 0) box(0x94e6d4, x, 14.25, z, w * 0.39, 0.04, 0.19)
    }
    for (let i = 0; i < 35; i++) {
        const angle = i * 2.39996
        const x = -176 + Math.cos(angle) * 23,
            z = -74 + Math.sin(angle) * 26
        if (x < -191 || x > -160 || z > -51 || z < -96) continue
        const y = yAt(x, z)
        if (y > 14.5) {
            box(wood, x, y + 1, z, 0.38, 3, 0.38)
            add('cone', i % 2 ? 0x40885c : 0x256851, x, y + 3.6, z, 1.81, 5 + (i % 3), 1.81)
        }
    }
    box(wood, -197, 16.35, -75, 12, 2.7, 13)
    house(-197, 17.7, -75, 0xc58857, 0x385862)
    for (let j = 0; j < 11; j++) box(wood, -192 + j, 15.7, -75, 0.97, 0.27, 2.8)
    for (const x of [-191, -187, -183]) box(wood, x, 14, -75, 0.28, 4, 0.26)
}
