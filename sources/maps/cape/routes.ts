import type { Road } from './layout.ts'
import { makeRoute } from './branch.js'
export { makeRoute }
type Point = [number, number, number]
export type Plan = {
    id: string
    name: string
    note: string
    from: [number, number]
    to: [number, number]
    side: number
    via: Point[]
    start: [number, number]
}

// +1 leaves the outer edge, -1 leaves the inner edge. Locate junctions by world
// coordinates so changing the ring's sample spacing doesn't move a destination.
export const plans: Plan[] = [
    {
        id: 'beach',
        name: '灯塔海岸',
        note: '沿沙滩北行 · 右侧可停靠观海',
        from: [171, 114],
        to: [175, -20],
        side: 1,
        start: [190, 145],
        via: [
            [176, 7, 133],
            [193, 4.7, 146],
            [219, 4.5, 143],
            [242, 6, 121],
            [254, 8, 99],
            [255, 8, 88],
            [255, 8, 56],
            [255, 8, 45],
            [244, 9, 24],
            [218, 12, 9],
            [201, 14, -8]
        ]
    },
    {
        id: 'tunnel',
        name: '穿山隧道',
        note: '通过山腹 · 出口转向山脊',
        from: [173, -4],
        to: [107, -88],
        side: -1,
        start: [157, -5],
        via: [
            [155, 15, -5],
            [140, 17, -12],
            [135, 18, -25],
            [135, 23, -58],
            [130, 25, -70],
            [119, 27, -78]
        ]
    },
    {
        id: 'ridge',
        name: '风车营地',
        note: '沿盘山路爬升 · 经过草甸和营地',
        from: [61, -30],
        to: [-8, -125],
        side: -1,
        start: [25, 1],
        via: [
            [59, 35, -11],
            [42, 36, 3],
            [18, 37, 0],
            [-8, 38, -16],
            [-18, 39, -35],
            [-18, 40, -57],
            [-27, 42, -80],
            [-16, 44, -101]
        ]
    },
    {
        id: 'brook',
        name: '松溪木桥',
        note: '穿过林间木桥 · 沿湖经过小屋',
        from: [-213, -59],
        to: [-127, -84],
        side: -1,
        start: [-195, -54],
        via: [
            [-194, 17, -54],
            [-181, 18, -42],
            [-161, 20, -42],
            [-151, 22, -55],
            [-154, 23, -67],
            [-151, 25, -79],
            [-143, 26, -84]
        ]
    },
    {
        id: 'garage',
        name: '海湾车库',
        note: '下坡进入地下车库 · 穿过住宅区回到环岛路',
        from: [-26, 114],
        to: [1, 114],
        side: -1,
        start: [-26, 103],
        via: [
            [-26, 4, 97],
            [-26, 2, 84],
            [-26, 2, 76],
            [-26, 2, 51],
            [-26, 2, 43],
            [-23, 4, 31],
            [-7, 6, 21],
            [14, 7, 25],
            [26, 8, 42],
            [20, 8, 60],
            [3, 8, 73],
            [0, 9, 91]
        ]
    }
]
export type Route = ReturnType<typeof makeRoute>
export function junction(routes: Route[], index: number, side: number) {
    return routes.some((route) =>
        [route.from, route.to].some(
            (m) => (side === 0 || m.side === side) && index >= m.index - m.span && index < m.index + m.span
        )
    )
}

export function closestRoute(routes: Route[], x: number, z: number) {
    let best = Infinity,
        route = routes[0],
        index = 0
    for (const r of routes) {
        for (let i = 0; i < r.centers.length; i++) {
            const p = r.centers[i],
                d = (x - p.x) ** 2 + (z - p.z) ** 2
            if (d < best) {
                best = d
                route = r
                index = i
            }
        }
    }
    return { route, index, point: route.centers[index], d: Math.sqrt(best) }
}
export function routeSpawn(route: Route) {
    const { point, index } = closestRoute([route], ...route.start)
    const n = route.normals[index]
    const position = point.clone().addScaledVector(n, 1.65)
    position.y = (route.heightAt({ x: position.x, y: position.y + 2, z: position.z }) ?? point.y) + 1.45
    return { position, yaw: Math.atan2(n.x, n.z) }
}

// The parking aprons run north-south. The bays themselves face east or west.
export const bays = [
    ...Array.from({ length: 6 }, (_, i) => ({ name: '白帆观景台', x: 264, y: 8, z: 59 + i * 5 })),
    ...Array.from({ length: 5 }, (_, i) => ({ name: '海湾车库', x: -35, y: 2, z: 53 + i * 5 }))
]
export function inBay(x: number, z: number, speed: number, forwardX: number) {
    if (speed >= 0.25 || Math.abs(forwardX) <= 0.97) return
    return bays.find((b) => Math.abs(x - b.x) < 1.15 && Math.abs(z - b.z) < 1.25)?.name
}
export function routeArea(r: Route, x: number, z: number) {
    if (r.id === 'beach') return z > 50 && z < 95 ? '白帆观景台' : '沙滩公路'
    if (r.id === 'garage') return x < -15 && z >= 42 && z < 87 ? '海湾车库' : '海湾住宅区'
    if (r.id === 'ridge') return z < -24 && z > -65 ? '风车营地' : '云岭山路'
    if (r.id === 'brook') return x > -184 && x < -161 && z > -53 ? '松溪木桥' : '湖畔林道'
    return r.name
}
export function groundHeight(road: Road, p: { x: number; y: number; z: number }) {
    const h = road.heightAt(p)
    if (h !== undefined) return h
    return closestRoute(road.routes, p.x, p.z).route.heightAt(p) ?? 0
}
