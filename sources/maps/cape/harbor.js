import * as T from 'three/webgpu'
import { streets, garden, walls, stalls, junctions, marina } from './town.ts'

const white = 0xfff3d3,
    blue = 0x18586b,
    coral = 0xe55438,
    ink = 0x233949,
    gold = 0xfdb246
export function harbor(scene, add, beam, palm) {
    const box = (...args) => add('box', ...args)
    function plaque(text, x, y, z, yaw, w, h, background = '#144c61') {
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 128
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = background
        ctx.fillRect(0, 0, 512, 128)
        ctx.strokeStyle = ctx.fillStyle = '#fff3da'
        ctx.lineWidth = 4
        ctx.strokeRect(7, 7, 498, 114)
        ctx.font = 'bold 72px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(text, 256, 64, 470)
        const map = new T.CanvasTexture(canvas)
        map.colorSpace = T.SRGBColorSpace
        const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }))
        mesh.position.set(x, y, z)
        mesh.rotation.y = yaw
        scene.add(mesh)
    }
    // Broad turning surfaces, raised sidewalks and an unobstructed circulation lane.
    for (const r of streets) {
        const [x, z, u, v] = r
        box(r === marina ? 0x62707a : 0x435264, (x + u) / 2, 3.77, (z + v) / 2, u - x, 0.46, v - z)
    }
    box(0xc9ad84, -91.5, 3.52, 139, 88, 0.46, 32)
    box(0x9a6948, -91.5, 1.75, 154, 88, 3.8, 1)
    for (const [x, z, u, v] of walls) {
        const w = u - x,
            d = v - z
        box(white, (x + u) / 2, 4.1, (z + v) / 2, w + 0.17, 0.21, d + 0.17)
        if (z === 149 || z === 128 || x === -135 || x === -48) {
            box(blue, (x + u) / 2, 4.73, (z + v) / 2, w + 0.12, 0.12, d + 0.12)
            for (let i = 0; i < w + d; i += 3) box(blue, x + (w ? i : 0), 4.43, z + (d ? i : 0), 0.14, 0.8, 0.14)
        } else {
            box(0xc6996e, (x + u) / 2, 4.4, (z + v) / 2, w + 0.22, 0.48, d + 0.22)
            box(0x599c62, (x + u) / 2, 4.75, (z + v) / 2, w + 0.31, 0.32, d + 0.31)
        }
    }
    for (const x of junctions) {
        for (let z = 51; z <= 101; z += 7) box(gold, x, 4.022, z, 0.14, 0.04, 3)
        for (const z of [105, 122]) for (let k = -5; k <= 5; k++) box(white, x + k, 4.024, z, 0.46, 0.04, 1.55)
        const sx = x - 10
        box(ink, sx, 6.8, 107, 0.19, 6, 0.19)
        box(blue, sx, 9.35, 110.5, 0.19, 0.2, 7.2)
        box(blue, sx, 8.43, 113.5, 0.17, 1.9, 7.3)
        plaque('← 钟楼   P →', sx - 0.1, 8.43, 113.5, -Math.PI / 2, 7.1, 1.75)
        plaque('← P   钟楼 →', sx + 0.1, 8.43, 113.5, Math.PI / 2, 7.1, 1.75)
    }
    for (const { x, z } of stalls) {
        box(white, x - 2.5, 4.018, z, 0.13, 0.035, 7)
        box(white, x, 4.018, z + 3.5, 5, 0.035, 0.13)
        box(gold, x, 4.08, z + 2.9, 2.4, 0.16, 0.33)
        box(blue, x, 4.02, z - 0.5, 1.9, 0.04, 2.2)
        box(white, x + 0.38, 4.05, z - 0.5, 0.21, 0.03, 1.5)
        box(white, x, 4.05, z + 0.17, 0.85, 0.03, 0.18)
        box(white, x, 4.05, z - 0.55, 0.85, 0.03, 0.18)
        box(white, x - 0.36, 4.05, z - 0.18, 0.18, 0.03, 0.74)
    }
    box(white, -51.5, 4.018, 144.5, 0.13, 0.035, 7)
    for (const x of [-132, -101, -82, -51]) {
        palm(x, 3.62, 152, 6)
        box(0x905431, x + 3, 4.1, 152, 3, 0.29, 0.89)
        for (const s of [-1, 1]) box(ink, x + 3 + s, 3.9, 152, 0.23, 0.62, 0.68)
    }
    // Painted shop fronts, striped canopies and a clock visible from both streets.
    function shop(x, z, i, dir = 1) {
        const y = 10 + (i % 3) * 2,
            c = [0xe58956, 0xf6cb82, 0x78bfad, 0xf79980][i % 4]
        const trim = i % 2 ? coral : blue
        box(c, x, 3.4 + y / 2, z, 10, y, 11)
        add('roof', trim, x, 4.8 + y, z, 8.1, 3.2, 8.6)
        box(ink, x, 5.9, z + dir * 5.55, 8.8, 4.3, 0.18)
        for (const k of [-4, -1.5, 1.5, 4]) box(white, x + k, 6, z + dir * 5.75, 0.17, 4.4, 0.17)
        for (let j = 0; j <= 10; j++) box(j % 2 ? white : trim, x - 4.5 + 0.9 * j, 8, z + dir * 6.35, 0.92, 0.33, 2)
        for (let f = 9; f < y + 2; f += 3) {
            for (const k of [-3, 0, 3]) box(blue, x + k, f + 1, z + dir * 5.55, 1.55, 1.9, 0.22)
            box(white, x, f, z + dir * 5.84, 9.6, 0.21, 0.75)
        }
        box(0xe2c69f, x, 3.69, z + dir * 6.9, 10, 0.54, 3)
    }
    const names = ['潮声书店', '帆影咖啡', '海盐冰室', '灯塔邮局', '湾区花房', '日落面包']
    for (let j = 0; j < 6; j++) {
        const x = -119 + j * 11
        shop(x, 31, j)
        plaque(names[j], x, 8.63, 37.67, 0, 5.6, 1.37, j % 2 ? '#bc482c' : '#18586b')
        if (j % 2 === 0) palm(x - 3, 3.5, 38, 6)
    }
    for (const x of [-130, -53]) {
        for (let j = 0; j < 4; j++) {
            const z = 48 + j * 11
            shop(x, z, j + 1)
            for (let k = 0; k < 3; k++) box(blue, x + (x < -100 ? 5.05 : -5.05), 7, z - 3 + 3 * k, 0.3, 4.5, 1.9)
        }
    }
    for (const x of [-96, -87]) {
        box(blue, x, 7.52, 104, 5.3, 1.28, 0.2)
        plaque(x === -96 ? '帆影商店' : '海风里', x, 7.55, 104.12, 0, 5.1, 1.23)
    }
    const x = (garden[0] + garden[2]) / 2,
        z = (garden[1] + garden[3]) / 2
    box(0x65ad69, x, 3.93, z, 17, 0.5, 14)
    for (const s of [-1, 1])
        for (const t of [-1, 1]) {
            const u = x + s * 6,
                v = z + t * 4.6
            add('pipe', 0xb26f4c, u, 5.45, v, 0.26, 3, 0.26)
            add('rock', s === t ? 0xf7887c : 0xeeb64c, u, 8, v, 2.6, 2.3, 2.6)
        }
    add('pipe', white, x, 4.58, z, 5, 0.86, 5)
    add('pipe', 0x32bdbb, x, 5.07, z, 4.55, 0.15, 4.55)
    box(0xf2ac59, x, 11, z, 4, 13, 4)
    for (const h of [6, 13, 17.5]) box(white, x, h, z, 4.7, 0.52, 4.7)
    add('roof', coral, x, 20, z, 4.27, 5, 4.27)
    box(gold, x, 22.75, z, 0.21, 2, 0.21)
    for (const s of [-1, 1]) {
        box(blue, x, 15.2, z + s * 2.06, 3.1, 3.1, 0.14)
        beam(white, [x, 15.2, z + s * 2.17], [x - 0.7, 15.95, z + s * 2.17], 0.17)
        beam(white, [x, 15.2, z + s * 2.17], [x + 1, 15.6, z + s * 2.17], 0.17)
    }
}
