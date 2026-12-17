import { BufferGeometry, Color, Float32BufferAttribute, Quaternion, Vector3 } from 'three/webgpu'
import { route, islandHeight } from './ridge.js'

const up = new Vector3(0,1,0)
const edge = (row,offset,lift=0) => row.p.clone().addScaledVector(row.side,offset).addScaledVector(up,lift)

// One indexed mesh per surface. The road and hill triangles are shared with Rapier.
export function buildRidge() {
    const colliders = []
    function surface() {
        const vertices = [], colors = [], indices = []
        const tint = new Color()
        return {
            point(p,color) {
                vertices.push(p.x,p.y,p.z)
                tint.setHex(color).toArray(colors,colors.length)
            },
            join(a,b,c,d) { indices.push(a,b,c,c,b,d) },
            quad(a,b,c,d,color) {
                const i = vertices.length/3
                for(const p of [a,b,c,d]) this.point(p,color)
                this.join(i,i+1,i+2,i+3)
            },
            finish(solid) {
                const geometry = new BufferGeometry()
                geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
                geometry.setAttribute('ridgeTint',new Float32BufferAttribute(colors,3))
                geometry.setIndex(indices)
                geometry.computeVertexNormals()
                if(solid) colliders.push({shape:'trimesh', category:'floor',
                    parameters:[geometry.attributes.position.array, new Uint32Array(indices)]})
                return geometry
            }
        }
    }

    const land = surface(), road = surface(), trim = surface()
    for(let z=-76; z<=76; z++) {
        for(let x=-206; x<=-96; x++) {
            const y = islandHeight(x,z)
            const tint = y<.6 ? 0xffbe78 : y>14 ? 0xacc453 : y>8 ? 0x86ae47 : 0x9fbd40
            land.point({x,y,z},tint)
            const k = (z+76)*111+x+206
            if(x>-206 && z>-76) land.join(k-112,k-1,k-111,k)
        }
    }

    for(const [i,row] of route.entries()) {
        const bridge = row.p.x > -102
        const tint = bridge ? 0x655668 : 0x433d49
        road.point(edge(row,-4),tint)
        road.point(edge(row,row.width),tint)
        if(!i) continue
        const prev = route[i-1], k = 2*i
        road.join(k-2,k-1,k,k+1)
        function stripe(left,right,color) {
            trim.quad(edge(prev,left,.028),edge(prev,right,.028),edge(row,left,.028),edge(row,right,.028),color)
        }
        if(i%6 < 3) stripe(-.065,.065,0xffcf65)
        for(const sign of [-1,1]) {
            const a = edge(prev,sign<0 ? -4 : prev.width)
            const b = edge(row,sign<0 ? -4 : row.width)
            const inset = (p,r) => p.clone().addScaledVector(r.side,-sign*.24).addScaledVector(up,.022)
            const curb = i%8 < 4 && !bridge ? 0xe96940 : 0xffe3b6
            trim.quad(a.clone().addScaledVector(up,.02),b.clone().addScaledVector(up,.02),inset(a,prev),inset(b,row),curb)
            // Fascia under the roadway doubles as a retaining wall at the shoreline.
            trim.quad(a,b,a.clone().addScaledVector(up,-.65),b.clone().addScaledVector(up,-.65),0x786259)
            if(i<4 || i>route.length-4) continue
            const delta = b.clone().sub(a)
            const rail = bridge ? 0xc94437 : 0xac7445
            trim.quad(a.clone().addScaledVector(up,.34),b.clone().addScaledVector(up,.34),
                a.clone().addScaledVector(up,.62),b.clone().addScaledVector(up,.62),rail)
            trim.quad(a.clone().addScaledVector(up,.62),b.clone().addScaledVector(up,.62),
                inset(a,prev).addScaledVector(up,.60),inset(b,row).addScaledVector(up,.60),0xffdb96)
            if(i%4 === 0) {
                const bottom = bridge ? -2 : b.y-.65
                for(const axis of [row.side,delta.normalize()]) {
                    const l = b.clone().addScaledVector(axis,-.14), r = b.clone().addScaledVector(axis,.14)
                    trim.quad(l.clone().setY(bottom),r.clone().setY(bottom),l.setY(b.y+.8),r.setY(b.y+.8),0x684137)
                }
            }
            if(i%3 === 0) {
                // Span three short sections per barrier collider.
                const start = route[i-3]
                const from = edge(start,sign<0 ? -4 : start.width)
                const direction = b.clone().sub(from)
                const rotation = new Quaternion().setFromAxisAngle(up,Math.atan2(direction.x,direction.z))
                colliders.push({shape:'cuboid', position:from.lerp(b,.5).addScaledVector(up,.31),
                    quaternion:rotation, parameters:[.14,.34,direction.length()/2+.08]})
            }
        }
    }
    return { land:land.finish(true), road:road.finish(true), trim:trim.finish(false), colliders }
}
