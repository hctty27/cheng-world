import { BoxGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Open at both ends. The western landing sits beyond the last bowling pin.
export const pierSpawn = { x: -6, z: 88, rotation: 0 }
export function buildPier() {
    const path = new CatmullRomCurve3([
        [-22, .025, 71], [-22, .15, 78], [-19, .32, 85], [-12, .35, 88],
        [0, .35, 88], [16, .35, 88], [24, .32, 86], [28, .18, 81], [28, .025, 74]
    ].map(p => new Vector3(...p)))
    const centers = path.getSpacedPoints(112)
    const parts = [], colliders = [], vertices = [], indices = []
    const wood = 0x97583c, cream = 0xffe5b2, iron = 0x344153, coral = 0xe45639
    function paint(geometry, tint, position, quaternion = new Quaternion()) {
        const colors = new Float32Array(geometry.attributes.position.count * 3)
        const color = new Color(tint)
        for(let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
        geometry.setAttribute('pierTint', new Float32BufferAttribute(colors, 3))
        parts.push(geometry.applyQuaternion(quaternion).translate(...position.toArray()))
    }
    function box(position, size, tint, quaternion, solid = false) {
        paint(new BoxGeometry(...size), tint, position, quaternion)
        if(solid) colliders.push({ shape: 'cuboid', parameters: size.map(v => v/2), position, quaternion })
    }
    const up = new Vector3(0, 1, 0)
    const edges = centers.map((p, i) => {
        const side = path.getTangentAt(i / (centers.length - 1)).cross(up).normalize()
        const pair = [-1, 1].map(sign => p.clone().addScaledVector(side, sign * 3.6))
        for(const edge of pair) vertices.push(...edge.toArray())
        if(i) {
            const a = 2 * i
            indices.push(a-2, a-1, a, a, a-1, a+1)
        }
        return pair
    })
    // Each plank uses the exact four deck corners, including the outside of each bend.
    for(let i = 1; i < centers.length; i++) {
        const plank = new BoxGeometry()
        const pos = plank.attributes.position
        for(let j = 0; j < pos.count; j++) {
            const edge = edges[pos.getZ(j) > 0 ? i : i-1][pos.getX(j) > 0 ? 0 : 1]
            pos.setXYZ(j, edge.x, edge.y + (pos.getY(j) > 0 ? 0 : -.28), edge.z)
        }
        plank.computeVertexNormals()
        paint(plank, [0xce8958, 0xd89560, 0xd28e59, 0xc78253][i%4], new Vector3())
        for(const side of [0, 1]) {
            const a = edges[i-1][side], b = edges[i][side]
            const delta = b.clone().sub(a)
            const rotation = new Quaternion().setFromAxisAngle(up, Math.atan2(delta.x, delta.z))
            const middle = a.clone().lerp(b, .5)
            box(middle.clone().addScaledVector(up, .16), [.24,.32,delta.length()+.04], wood, rotation, true)
            box(middle.addScaledVector(up, .55), [.13,.12,delta.length()+.04], cream, rotation)
            if(i%5 === 1 || i === centers.length-1) {
                box(b.clone().addScaledVector(up, -.55), [.32,2.6,.32], wood)
                box(b.clone().addScaledVector(up, .77), [.35,.12,.35], cream)
                if(i%20 === 1) {
                    box(b.clone().addScaledVector(up, 1), [.24,.36,.24], 0xffb53b)
                    box(b.clone().addScaledVector(up, 1.21), [.38,.1,.38], iron)
                }
            }
        }
    }
    colliders.push({ shape: 'trimesh', category: 'floor', parameters: [new Float32Array(vertices), new Uint32Array(indices)] })

    // A striped beacon on its own stone footing, clear of the carriageway.
    const beaconStart = parts.length
    function tier(y, bottom, top, height, tint) {
        paint(new CylinderGeometry(top, bottom, height, 12), tint, new Vector3(-2,y,82.5))
    }
    tier(-.45, 2, 1.85, 2.1, 0x786563)
    for(let i = 0; i < 5; i++) tier(1.2 + i*1.2, 1.5-i*.13, 1.37-i*.13, 1.2, i%2 ? coral : cream)
    tier(6.72, 1.4, 1.4, .24, iron)
    tier(7.45, .82, .82, 1.22, 0xffc44a)
    for(let i = 0; i < 8; i++) {
        const angle = i * Math.PI/4
        box(new Vector3(-2+.82*Math.cos(angle),7.45,82.5+.82*Math.sin(angle)), [.09,1.24,.09], iron)
    }
    tier(8.12, 1.12, 1.12, .14, iron)
    tier(8.65, 1.14, .1, .94, coral)
    tier(9.35, .06, .06, .6, iron)
    const scale = .66
    for(const part of parts.slice(beaconStart))
        part.translate(2,0,-82.5).scale(scale,scale,scale).translate(-2,0,82.5)
    colliders.push({ shape: 'cylinder', position: new Vector3(-2,3.3*scale,82.5), parameters: [4.8*scale,1.5*scale] })
    return { geometry: mergeGeometries(parts), colliders, centers }
}
