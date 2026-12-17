import { CatmullRomCurve3, Vector3, MathUtils } from 'three/webgpu'

// Both approaches enter the western inlet between the two legs of the race course.
const curve = new CatmullRomCurve3([
    [-52,.035,-10], [-65,.55,-10], [-84,1,-12], [-100,1.2,-17],
    [-114,2,-26], [-120,4,-44], [-130,5.5,-56], [-148,7,-57],
    [-158,8.5,-48], [-156,10,-38], [-138,12,-31], [-129,13.5,-21],
    [-134,15,-10], [-151,16,-6], [-173,16,-6], [-184,15,3],
    [-183,13,20], [-174,11,37], [-159,9,51], [-139,7,54],
    [-122,5,46], [-115,3,30], [-103,1.4,17], [-88,.9,7],
    [-76,.5,5], [-64,.2,6], [-56,.035,6.6]
].map(p => new Vector3(...p)))
curve.arcLengthDivisions = 1500
const count = Math.ceil(curve.getLength())
export const route = curve.getSpacedPoints(count).map((p,i) => {
    const tangent = curve.getTangentAt(i/count)
    const side = tangent.clone().cross(new Vector3(0,1,0)).normalize()
    // Widen the north shoulder at the crest into a pull-off.
    const bay = 4 * MathUtils.smoothstep(p.x,-175,-167) * (1-MathUtils.smoothstep(p.x,-156,-148))
    const width = 4 + (p.y > 15.5 ? bay : 0)
    return { p, side, width, yaw: Math.atan2(-tangent.z,tangent.x) }
})

export const stops = {
    ridge: route.find(({p}) => p.x < -159 && p.y > 15.9),
    grove: route.find(({p}) => p.x > -153 && p.z > 50)
}

// Sample the same centerline for grading, roadside planting and the chase camera.
export function nearestRoad(x,z) {
    let best = Infinity, height = 0, margin = Infinity
    for(let i = 1; i < route.length; i++) {
        const { p:a, side, width } = route[i-1], b = route[i].p
        const dx = b.x-a.x, dz = b.z-a.z
        const t = MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz),0,1)
        const u = x-a.x-t*dx, v = z-a.z-t*dz
        const d = u*u+v*v
        if(d >= best) continue
        best = d
        height = a.y + t*(b.y-a.y)
        margin = Math.sqrt(d) - (u*side.x+v*side.z > 0 ? width : 4)
    }
    return {height, margin}
}

export function islandHeight(x,z,road = nearestRoad(x,z)) {
    const u = (x+150)/54, v = z/73
    const coast = 1 - u**4 - v**4 + .13*Math.sin(x*.18+z*.11) + .1*Math.cos(z*.26) - .12*Math.cos(z*.09+x*.06)
    const hill = 5 + 12*Math.exp(-((x+156)**2+(z+21)**2)/650)
        + 4*Math.sin(x*.095)*Math.cos(z*.11) + .55*Math.sin(z*.42+x*.24)
    const shoulder = road.height - .14 - .04*Math.max(0,road.margin)
    const y = MathUtils.lerp(shoulder,hill,MathUtils.smoothstep(road.margin,2,12))
    return MathUtils.lerp(-1.55,y,MathUtils.smoothstep(coast,.02,.31))
}

export function ridgeGround({x,z}) {
    if(x > -48 || x < -207 || Math.abs(z)>76) return 0
    const road = nearestRoad(x,z)
    if(road.margin <= 0) return road.height
    return x < -96 ? Math.max(0,islandHeight(x,z,road)) : 0
}

export function woodland() {
    const trees = [
        [-154,-17,'birch'],[-148,-15,'oak'],[-163,-19,'oak'],[-174,-16,'birch'],
        [-153,45,'cherry'],[-161,41,'cherry'],[-141,46,'cherry'],[-146,61,'cherry'],
        [-152,63,'cherry'],[-159,58,'cherry'],[-137,62,'oak'],[-166,54,'oak']
    ].filter(([x,z]) => nearestRoad(x,z).margin>1.7)
        .map(([x,z,species]) => ({x,z,species,y:islandHeight(x,z)-.2,scale:1.12,angle:x}))
    const random = (() => {
        let n = 279
        return () => ((n = (Math.imul(n,1664525)+1013904223)>>>0)/4294967296)
    })()
    for(let i=0; i<480; i++) {
        const x = -201+random()*101, z = -70+random()*140
        const road = nearestRoad(x,z), y = islandHeight(x,z,road)
        if(y < 1 || road.margin < 3 || (x < -145 && x > -180 && Math.abs(z+6)<16)) continue
        if(Math.abs(islandHeight(x+1,z)-y) + Math.abs(islandHeight(x,z+1)-y) > 1.25) continue
        if(trees.some(t => (x-t.x)**2+(z-t.z)**2 < 20)) continue
        const species = z < 0 ? 'birch' : random()<.23 ? 'cherry' : 'oak'
        trees.push({x,y:y-.22,z,species,angle:random()*6.28,scale:.75+random()*.54})
    }
    return trees
}
