import {center,half,limit} from './islands.js'
import { CatmullRomCurve3, Vector3, MathUtils } from 'three/webgpu'

// Preserve the junction at x=-113 and fit both hairpins inside the smaller coast.
export const westX = x => -113 + (x+113)*.9
export const westZ = z => z*1.29
export const lake = {x:-145,z:32,rx:12,rz:19}
export const lakeRadius = (x,z) => Math.hypot((x-lake.x)/lake.rx,(z-lake.z)/lake.rz)

// Both ends share the straight at the foot of the pass.
const curve = new CatmullRomCurve3([
    [-113,1.4,0], [-113,1.4,-10], [-113,1.5,-17],
    [-114,2,-26], [-120,4,-44], [-130,5.5,-56], [-148,7,-57],
    [-155,7.9,-54], [-158.3,8.45,-47], [-158,9,-39], [-154.5,9.6,-33.5],
    [-148,10.4,-31], [-138,11.7,-30], [-132,12.5,-27.5], [-129,13.2,-21],
    [-129.5,13.9,-14], [-133.5,14.6,-9], [-140,15.4,-6.5], [-151,16,-6], [-173,16,-6], [-184,15,3],
    [-183,13,20], [-174,11,37], [-159,9,51], [-139,7,54],
    [-122,5,46], [-115,3,30], [-113,1.5,17], [-113,1.4,10], [-113,1.4,0]
].map(p => new Vector3(westX(p[0]),p[1],westZ(p[2]))))
curve.arcLengthDivisions = 1500
const count = Math.ceil(curve.getLength())
export const route = curve.getSpacedPoints(count).map((p,i) => {
    const tangent = curve.getTangentAt(i/count)
    const side = tangent.clone().cross(new Vector3(0,1,0)).normalize()
    // Widen the north shoulder at the crest into a pull-off.
    const bay = 4 * MathUtils.smoothstep(p.x,westX(-175),westX(-167)) * (1-MathUtils.smoothstep(p.x,westX(-156),westX(-148)))
    const width = 4 + (p.y > 15.5 ? bay : 0)
    if(p.x > -116 && Math.abs(p.z)<14) {
        p.set(-113,1.4,p.z)
        side.set(1,0,0)
    }
    return { p, side, width, yaw: Math.atan2(-tangent.z,tangent.x) }
})

// A single grade and alignment drive both the deck and the banks below it.
function alignment(d) {
    const t = MathUtils.clamp((d-9)/48,0,1)
    const bend = Math.sin(Math.PI*t)**2
    return {
        z: -7 + 7*MathUtils.smootherstep(t,0,1) - 2.4*bend,
        y: .04 + 1.36*MathUtils.smootherstep(d,9,56) + .72*bend,
        dz: (210*t*t*(1-t)**2-2.4*Math.PI*Math.sin(2*Math.PI*t))/48
    }
}

export const bridge = Array.from({length:133},(_,i) => {
    const d = i*.5
    const {y,z,dz} = alignment(d)
    const p = new Vector3(-43-d,y,z)
    const radius=d<33?6:9
    const distance=Math.min(d,66-d,radius)
    const width=4+radius-Math.sqrt(distance*(2*radius-distance))
    const side = new Vector3(-dz,0,-1).normalize()
    return {p,side,width,yaw:Math.atan2(-dz,-1)}
})

// The open channel lies between two sloping, asymmetric headlands.
export function bankHeight(x,z) {
    const d=-43-x
    const {y,z:axis}=alignment(d)
    const v=z-axis
    const spread=5+13*MathUtils.smoothstep(Math.abs(d-31),12,32)
    const toe=(d<31?16-d:d-46)+1.5*Math.sin(.45*v)-.028*v*v
    const cross=spread-Math.abs(v)+1.25*Math.sin(x*.47+v*.32)
    const edge=Math.min(cross,toe,d-2)
    return MathUtils.lerp(-1.55,y-.12,MathUtils.smoothstep(edge,-3,3))
}

export const stops = {
    westBridge: bridge[39],
    ridge: route.find(({p}) => p.x < westX(-159) && p.y > 15.9),
    camp: route.find(({p}) => p.x < -173 && p.z > 16),
    grove: route.find(({p}) => p.x > westX(-153) && p.z > 62)
}

// Sample the same centerline for grading, roadside planting and the chase camera.
function project(rows,x,z) {
    let best = Infinity, height = 0, margin = Infinity
    for(let i = 1; i < rows.length; i++) {
        const { p:a, side, width } = rows[i-1], b = rows[i].p
        const dx = b.x-a.x, dz = b.z-a.z
        const t = MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz),0,1)
        const u = x-a.x-t*dx, v = z-a.z-t*dz
        const d = u*u+v*v
        if(d >= best) continue
        best = d
        height = a.y + t*(b.y-a.y)
        margin = Math.sqrt(d) - (rows===bridge || u*side.x+v*side.z > 0 ? MathUtils.lerp(width,rows[i].width,t) : 4)
    }
    return {height, margin}
}

export function nearestRoad(x,z) {
    const ring = project(route,x,z)
    if(x < -109 || Math.abs(z)>25) return ring
    const approach = project(bridge,x,z)
    return approach.margin < ring.margin ? approach : ring
}

export function islandHeight(x,z,road = nearestRoad(x,z)) {
    const u = (x+center)/45, v = z/91
    const coast = 1 - u**6 - v**6 + .12*Math.sin(x*.18+z*.11) + .13*Math.cos(z*.26) - .12*Math.cos(z*.09+x*.06)
    const hill = 5 + 17*Math.exp(-((x+154)**2+(z+34)**2)/510)
        + 4*Math.sin(x*.095)*Math.cos(z*.11) + .55*Math.sin(z*.42+x*.24)
    const shoulder = road.height - .14 - .04*Math.max(0,road.margin)
    const y = MathUtils.lerp(shoulder,hill,MathUtils.smoothstep(road.margin,2,12))
    const bank = MathUtils.smoothstep(lakeRadius(x,z),.95,1.46)
    const water = Math.max(bank,1-MathUtils.smoothstep(road.margin,3,10))
    const h=MathUtils.lerp(-1.55,y,Math.min(water,MathUtils.smoothstep(coast,.02,.31)))
    return x>=-108 && Math.abs(z)<24 ? Math.max(h,bankHeight(x,z)) : h
}

export function ridgeGround({x,z}) {
    if(x > -43 || x < -limit || Math.abs(z)>half) return 0
    const road = nearestRoad(x,z)
    if(road.margin <= 0) return road.height
    return Math.max(0,x < -96 ? islandHeight(x,z,road) : bankHeight(x,z))
}

export function woodland() {
    const trees = [
        [-154,-17,'birch'],[-148,-15,'oak'],[-163,-19,'oak'],[-174,-16,'birch'],
        [-153,45,'cherry'],[-161,41,'cherry'],[-141,46,'cherry'],[-146,61,'cherry'],
        [-152,63,'cherry'],[-159,58,'cherry'],[-137,62,'oak'],[-166,54,'oak']
    ].map(([x,z,s])=>[westX(x),westZ(z),s]).filter(([x,z]) => nearestRoad(x,z).margin>1.7 && islandHeight(x,z)>1)
        .map(([x,z,species]) => ({x,z,species,y:islandHeight(x,z)-.2,scale:1.12,angle:x}))
    // Carry the mainland cherry and oak canopy across the western landing.
    for(const [x,z,species,scale] of [
        [-104,-12,'oak',.98],[-101,-8,'cherry',.88],[-96,-9,'birch',.72],
        [-104,9,'cherry',1],[-100,13,'oak',.87],[-97,7,'oak',.78]
    ]) trees.push({x,z,y:islandHeight(x,z)-.17,species,scale,angle:z})
    const random = (() => {
        let n = 279
        return () => ((n = (Math.imul(n,1664525)+1013904223)>>>0)/4294967296)
    })()
    for(let i=0; i<950; i++) {
        const x = -186+random()*83, z = -86+random()*172
        if(Math.abs(x+166.7)<6 && Math.abs(z-17)<7) continue
        const road = nearestRoad(x,z), y = islandHeight(x,z,road)
        if(y < 1 || road.margin < 3 || (x < westX(-145) && x > westX(-180) && Math.abs(z+10)<21)) continue
        if(Math.abs(islandHeight(x+1,z)-y) + Math.abs(islandHeight(x,z+1)-y) > 1.25) continue
        if(trees.some(t => (x-t.x)**2+(z-t.z)**2 < 20)) continue
        const species = z < 0 ? 'birch' : random()<.23 ? 'cherry' : 'oak'
        trees.push({x,y:y-.22,z,species,angle:random()*6.28,scale:.75+random()*.54})
    }
    return trees
}
