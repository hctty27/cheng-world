import {half,limit,width,depth,stride} from './islands.js'
import { dressPass, dressSlopes } from './roadside.js'
import { BufferGeometry, Color, Float32BufferAttribute, Quaternion, Vector3 } from 'three/webgpu'
import { route, bridge, islandHeight, bankHeight } from './ridge.js'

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
            triangles(points,color) {
                for(const p of points) {
                    indices.push(vertices.length/3)
                    this.point(p,color)
                }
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

    const land = surface(), road = surface(), trim = surface(), lamps = surface()
    for(let iz=0; iz<=depth; iz++) {
        const z = iz-half
        for(let ix=0; ix<=width; ix++) {
            const x = ix-limit
            const y = islandHeight(x,z)
            const tint = y<.6 ? 0xffbe78 : y>14 ? 0xacc453 : y>8 ? 0x86ae47 : 0x9fbd40
            land.point({x,y,z},tint)
            const k = iz*stride+ix
            if(ix && iz) land.join(k-stride-1,k-1,k-stride,k)
        }
    }

    // Continue the island surface under both bridge approaches. Match the
    // island grid spacing at x=-96 and sink the two inner ends below water.
    const banks=surface()
    for(let j=0;j<=52;j++) for(let i=0;i<=53;i++) {
        const x=i-96,z=j-28,y=bankHeight(x,z)
        const k=j*54+i
        banks.point({x,y,z},y<-.22?0xeeb578:y<.08?0xb4b751:0x9fbd40)
        if(i&&j) banks.join(k-55,k-1,k-54,k)
    }

    // Oriented solids keep the rails, footings and lanterns in the same draw call.
    function block(center,axis,w,h,d,color,target=trim) {
        const along = new Vector3(-axis.z,0,axis.x)
        const v = []
        for(let i=0;i<8;i++) v.push(center.clone()
            .addScaledVector(axis,i&1?w/2:-w/2)
            .addScaledVector(up,i&2?h/2:-h/2)
            .addScaledVector(along,i&4?d/2:-d/2))
        for(const [a,b,c,e] of [[0,2,1,3],[4,5,6,7],[0,4,2,6],[1,3,5,7],[2,6,3,7],[0,1,4,5]])
            target.quad(v[a],v[b],v[c],v[e],color)
    }

    function ribbon(rows,crossing,base) {
        for(const [i,row] of rows.entries()) {
            const {p,side,width} = row
            const distance = Math.min(i,rows.length-1-i)
            const junction = !crossing && distance < 14
            const deck = crossing && distance>=28
            const tint = 0x383039
            const left = crossing ? -width : -4
            road.point(edge(row,left),tint)
            road.point(edge(row,width),tint)
            if(!i) continue
            const prev = rows[i-1], k = base+2*i
            road.join(k-2,k-1,k,k+1)
            function stripe(a,b,color) {
                trim.quad(edge(prev,a,.026),edge(prev,b,.026),edge(row,a,.026),edge(row,b,.026),color)
            }
            if(!junction && distance>5 && i%(crossing?12:6)<(crossing?6:3)) stripe(-.066,.066,0xffce70)
            if(crossing && (i===16 || i===rows.length-16)) {
                // Short yield bars on the outgoing lane at each end.
                const lane = i===16 ? -1 : 1
                for(let j=0;j<5;j++) stripe(lane*(.44+j*.63),lane*(.8+j*.63),0xffecd1)
            }
            if(!crossing && width>7.9 && i%6===0) {
                // Narrow lines across the two parking spaces, not a full slab.
                const start = prev.p.clone().lerp(p,.89)
                const mark = {p:start,side}
                trim.quad(edge(mark,4.25,.03),edge(mark,7.55,.03),
                    edge(row,4.25,.03),edge(row,7.55,.03),0xffedd5)
            }
            for(const sign of [-1,1]) {
                if(sign===1 && junction) continue
                const a = edge(prev,sign<0&&!crossing ? -4 : sign*prev.width)
                const b = edge(row,sign<0 ? left : width)
                const inset = (point,r,x,h) => point.clone().addScaledVector(r.side,-sign*x).addScaledVector(up,h)
                const curb = !crossing && row.side.angleTo(prev.side)>.046 && i%6<3 ? 0xda5039 : 0xffe8bc
                trim.quad(inset(a,prev,0,.022),inset(b,row,0,.022),inset(a,prev,.19,.022),inset(b,row,.19,.022),curb)
                trim.quad(a,b,inset(a,prev,0,-.68),inset(b,row,0,-.68),deck?0x895041:0x786259)
                if(crossing && distance<28) continue
                // Keep the inside of the pass open to grass and forest.
                const outer = sign===1
                if(!crossing && !outer && p.y<11) continue
                const rail = deck ? 0xb7432c : 0x875136
                for(const [low,high] of deck?[[.24,.34],[.63,.76]]:[[.32,.55]]) {
                    trim.quad(inset(a,prev,.08,low),inset(b,row,.08,low),
                        inset(a,prev,.08,high),inset(b,row,.08,high),rail)
                    trim.quad(inset(a,prev,-.08,low),inset(b,row,-.08,low),
                        inset(a,prev,-.08,high),inset(b,row,-.08,high),rail)
                    trim.quad(inset(a,prev,-.08,high),inset(b,row,-.08,high),
                        inset(a,prev,.08,high),inset(b,row,.08,high),deck?0xffbd66:0xd49757)
                }
                if(i%(crossing?6:4)===0) {
                    const lamp = crossing && (i-36)%30===0
                    block(inset(b,row,0,.18),side,.27,1.35,.27,deck?0x812e28:0x644036)
                    block(inset(b,row,0,.88),side,.34,.12,.34,0xffdf95)
                    if(lamp) {
                        block(inset(b,row,0,1.12),side,.22,.54,.22,0x513338)
                        block(inset(b,row,0,1.43),side,.52,.12,.52,0x373442)
                        block(inset(b,row,0,1.77),side,.39,.6,.39,0xffbd53,lamps)
                        block(inset(b,row,0,2.11),side,.64,.12,.64,0x363346)
                        block(inset(b,row,0,2.23),side,.33,.13,.33,0x714032)
                    }
                    if(deck && i%18===0) {
                        block(inset(b,row,.48,-1.85),side,.96,3.2,1.1,0x806561)
                        block(inset(b,row,.48,-.72),side,1.42,.46,1.5,0xc99d74)
                    }
                }
                const span = crossing ? 4 : 3
                if(i%span===0 && i>=span) {
                    const start = rows[i-span]
                    const from = edge(start,sign<0&&!crossing ? -4 : sign*start.width)
                    const direction = b.clone().sub(from)
                    const rotation = new Quaternion().setFromAxisAngle(up,Math.atan2(direction.x,direction.z))
                    colliders.push({shape:'cuboid',position:from.lerp(b,.5).addScaledVector(up,.31),
                        quaternion:rotation,parameters:[.14,.34,direction.length()/2+.06]})
                }
            }
        }
    }
    ribbon(route,false,0)
    ribbon(bridge,true,route.length*2)
    dressPass(trim,lamps,block,colliders)
    dressSlopes(trim,block,colliders)
    const terrain = land.finish(true)
    const approaches = banks.finish(true)
    const asphalt = road.finish(true)
    // Scenery's original asphalt shader fades its glints toward each verge.
    const uv = new Float32Array(asphalt.attributes.position.count*2)
    for(let i=0;i<uv.length;i+=2) {
        uv[i] = Math.floor(i/4)
        uv[i+1] = (i/2)%2
    }
    asphalt.setAttribute('uv',new Float32BufferAttribute(uv,2))
    return { land:terrain, banks:approaches, road:asphalt, trim:trim.finish(false), lamps:lamps.finish(false), colliders }
}
