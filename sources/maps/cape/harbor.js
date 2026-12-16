import * as T from 'three/webgpu'
import { garden, walls, stalls, junctions } from './town.ts'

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
    // Raised sidewalks and marina deck below the paved surfaces.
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
        const sx = x - 7.8
        box(ink, sx, 6.46, 107, 0.19, 5, 0.19)
        box(blue, sx, 8.85, 111.1, 0.19, 0.2, 8.4)
        box(blue, sx, 7.92, 114.3, 0.17, 1.9, 7.3)
        plaque('← 钟楼   P →', sx - 0.1, 7.92, 114.3, -Math.PI / 2, 7.1, 1.75)
        plaque('← P   钟楼 →', sx + 0.1, 7.92, 114.3, Math.PI / 2, 7.1, 1.75)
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
    // Local +Z points toward the street. Rotate the whole shop, including its trim, on the side streets.
    function shop(x, z, i, face = 0) {
        const y = 10 + (i % 3) * 2
        const paint = [0xeb9564, 0xffcf86, 0x82c6b6, 0xf89380][i % 4]
        const trim = [0x196177, 0xc54b34, 0x34765d, 0xe48936][i % 4]
        const part = (c, u, h, v, w, height, d) =>
            box(c, x + (face ? face * v : u), h, z + (face ? -face * u : v), face ? d : w, height, face ? w : d)
        part(paint, 0, 3.4 + y / 2, 0, 10, y, 11)
        part(white, 0, 3.4 + y, 0, 10.65, 0.37, 11.45)
        add('roof', trim, x, 4.8 + y, z, 8.1, 3.2, 8.6, (face * Math.PI) / 2)
        part(0x995a45, 3.25, y + 5, -1.7, 1.1, 3, 1.2)
        part(white, 3.25, y + 6.48, -1.7, 1.4, 0.28, 1.5)
        part(0xe2c69f, 0, 3.69, 6.9, 10, 0.54, 3)
        part(ink, 0, 5.9, 5.55, 8.8, 4.3, 0.18)
        for (const k of [-4.4, -1.4, 1.4, 4.4]) part(white, k, 6, 5.75, 0.17, 4.4, 0.17)
        part(trim, 0, 5.59, 5.76, 2.6, 3.18, 0.18)
        part(0x94d2d0, 0, 5.98, 5.86, 2.06, 2.1, 0.09)
        part(gold, 0.78, 5.11, 6, 0.13, 0.13, 0.14)
        for (const side of [-1, 1]) {
            // Lit display cases, shelves and books or pastries behind the shop window.
            part(0xeab978, side * 2.9, 5.86, 5.68, 2.75, 2.41, 0.06)
            for (const level of [4.8, 5.65]) {
                part(0x784e3d, side * 2.9, level, 5.76, 2.8, 0.1, 0.17)
                for (let k = 0; k < 5; k++) {
                    const h = 0.29 + ((i + k) % 3) * 0.13
                    part(
                        [trim, white, coral, blue][(i + k) % 4],
                        side * 2.9 - 1 + k * 0.5,
                        level + 0.05 + h / 2,
                        5.76,
                        0.36,
                        h,
                        0.12
                    )
                }
            }
            part(white, side * 4.72, 8.6, 5.49, 0.28, 9.4, 0.24)
            part(0xba6345, side * 4, 4.36, 7.1, 0.85, 0.83, 0.85)
            part(0x338568, side * 4, 5.08, 7.1, 1.12, 0.86, 1.1)
        }
        for (let j = 0; j <= 10; j++) {
            const fabric = j % 2 ? white : trim,
                u = -4.5 + 0.9 * j
            part(fabric, u, 7.82, 6.35, 0.9, 0.26, 2)
            part(fabric, u, 7.5, 7.31, 0.9, 0.59, 0.12)
        }
        for (let f = 9; f < y + 2; f += 3) {
            for (const k of [-3, 0, 3]) {
                part(white, k, f + 1.25, 5.57, 1.91, 2.24, 0.2)
                part(blue, k, f + 1.25, 5.7, 1.58, 1.99, 0.1)
                part(white, k, f + 1.25, 5.77, 0.09, 2, 0.09)
                part(0x98c9c0, k, f + 1.88, 5.78, 1.56, 0.45, 0.07)
            }
            part(white, 0, f, 5.94, 9.8, 0.19, 1.03)
            part(ink, 0, f + 0.76, 6.39, 9.8, 0.09, 0.09)
            for (let j = -8; j <= 8; j++) part(ink, j * 0.59, f + 0.41, 6.39, 0.074, 0.76, 0.08)
            for (const u of [-3, 3]) {
                part(0xb26143, u, f + 0.31, 6.48, 1.8, 0.45, 0.39)
                part(0x488641, u, f + 0.68, 6.48, 1.93, 0.43, 0.55)
                for (let j = -1; j <= 1; j++)
                    part(i % 2 ? gold : 0xfe7483, u + j * 0.54, f + 0.88, 6.62, 0.34, 0.3, 0.36)
            }
        }
    }
    const names = ['潮声书店', '帆影咖啡', '海盐冰室', '灯塔邮局', '湾区花房', '日落面包']
    for (let j = 0; j < 6; j++) {
        const x = -119 + j * 11
        shop(x, 31, j)
        box(ink, x, 8.62, 37.55, 6, 1.42, 0.24)
        plaque(names[j], x, 8.62, 37.69, 0, 5.9, 1.36, j % 2 ? '#bc482c' : '#18586b')
        if (j % 2 === 0) palm(x - 3, 3.5, 38, 6)
    }
    for (const x of [-130, -53]) {
        for (let j = 0; j < 4; j++) {
            const z = 48 + j * 11
            shop(x, z, j + (x === -130 ? 1 : 2), x === -130 ? 1 : -1)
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
    for (let side = 0; side < 4; side++) {
        const a = (side * Math.PI) / 2
        const point = (u, h, d) => [
            x + Math.sin(a) * d + Math.cos(a) * u,
            15.22 + h,
            z + Math.cos(a) * d - Math.sin(a) * u
        ]
        box(blue, ...point(0, 0, 2.06), 3.15, 3.15, 0.14, a)
        box(white, ...point(0, 0, 2.15), 2.86, 2.86, 0.06, a)
        for (let i = 0; i < 12; i++) {
            const angle = (i * Math.PI) / 6
            box(blue, ...point(1.16 * Math.sin(angle), 1.16 * Math.cos(angle), 2.2), 0.14, 0.14, 0.08, a)
        }
        beam(ink, point(0, 0, 2.25), point(-0.6, 0.62, 2.25), 0.16)
        beam(ink, point(0, 0, 2.25), point(0.91, 0.48, 2.25), 0.14)
        box(coral, ...point(0, 0, 2.32), 0.25, 0.25, 0.1, a)
        for (const h of [8, 11]) box(blue, ...point(0, h - 15.22, 2.02), 0.7, 1.65, 0.14, a)
    }
}
