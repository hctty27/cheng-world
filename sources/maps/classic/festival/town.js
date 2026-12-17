import {half,width,depth} from '../islands.js'
import {Vector3} from 'three/webgpu'
import {batch, fir, cottage, holidayTree, parcel} from './scenery.js'
import {mouth, eastHeight, snowCover, meadowTint, trailZ, gifts, trees, cottages, pond, plaza} from './layout.js'

export const routes = [
    [[124,6],[136,6]], [[164,6],[171,6],[171,47],[157,47],[157,62],[125,62],[125,47],[125,6]],
    [[125,6],[125,-27],[125,-62],[138,-62]],
    [[125,-27],[168,-27],[168,6]], [[150,-27],[150,-8]],
    [[150,20],[150,47],[125,47]], [[168,-27],[168,-37],[158,-37],[158,-50]]
]
export function onRoad(x,z) {
    return routes.some(path=>path.slice(1).some(([u,v],i)=>{
        const [a,b]=path[i]
        return x>=Math.min(a,u)-5 && x<=Math.max(a,u)+5 && z>=Math.min(b,v)-5 && z<=Math.max(b,v)+5
    }))
}
export function buildTown(winter) {
    const land=batch(), b=batch(), gold=batch(), light=batch(), shore=batch()
    const colliders=[], presents=[]
    function solid(x,y,z,w,h,d) {
        colliders.push({shape:'cuboid',position:new Vector3(x,y,z),parameters:[w/2,h/2,d/2]})
    }
    function trunk(x,z,r,h) {
        colliders.push({shape:'cylinder',position:new Vector3(x,eastHeight(x,z)+h/2,z),parameters:[h/2,r]})
    }
    const ice=0xaeddeb, cream=0xffefc8, wood=0x773e2c, red=0xc6383a
    function ground(mesh,x0,z0,columns,rows) {
        const row=columns+1
        for(let j=0;j<=rows;j++) for(let i=0;i<=columns;i++) {
            const x=x0+i,z=z0+j,y=eastHeight(x,z)
            mesh.point(x,y,z,meadowTint(x,z,y,winter))
            const k=j*row+i
            if(i&&j) mesh.indices.push(k-row-1,k-1,k-row,k-row,k-1,k)
        }
    }
    ground(land,96,-half,width,depth)
    ground(shore,78,-half,18,depth)
    const paving=winter?0xa09397:0xc88b5b
    // Continuous contrasting borders, with round corners at the side streets.
    for(const [r,y,tint] of [[3.85,.504,0xe6c79e],[3.42,.514,paving]]) {
        for(const path of routes) for(let i=1;i<path.length;i++) {
            const [x,z]=path[i-1], [u,v]=path[i]
            b.box((x+u)/2,y,(z+v)/2,x===u?r*2:Math.abs(u-x),.014,z===v?r*2:Math.abs(v-z),tint)
            b.cone(u,y,v,r,.014,tint,1,20)
        }
    }
    // Leave a curved opening in the kerb, tapering into the dirt path.
    for(const [extra,y,tint] of [[.4,.524,0xe6c79e],[0,.527,paving]]){
        for(const [i,{x,z,radius}] of mouth.entries()){
            const k=b.vertexCount
            for(const sign of [-1,1]) b.point(x,y,z+sign*(radius+extra*i/16),tint)
            if(i)b.indices.push(k-2,k-1,k,k,k-1,k+1)
        }
    }
    for(const [r,y,c] of [[15.8,.53,cream],[15.35,.55,0xa85d4e],[12.8,.57,cream],[12.4,.59,0xba8d6f],[7,.61,cream],[6.65,.63,0x963d3c]]) {
        b.cone(plaza.x,y,plaza.z,r,.03,c,1,56)
    }
    // Inlaid stars and paired lanterns leave both axes through the square open.
    for(let i=0;i<32;i++){
        const a=i*Math.PI/16, dx=Math.cos(a), dz=Math.sin(a)
        const x=plaza.x+14*dx, z=plaza.z+14*dz
        for(const angle of [0,Math.PI/4]) b.box(x,.578,z,.55,.02,.55,0xffda8a,0,angle)
        if(i%8!==4)continue
        const u=plaza.x+16.7*dx,v=plaza.z+16.7*dz
        b.cone(u,.83,v,.55,.66,wood,.73,8)
        b.cone(u,2.23,v,.17,2.52,0x324749,.8,8)
        b.cone(u,3.43,v,.49,.19,wood,1,6)
        light.cone(u,3.96,v,.35,.88,0xffc65d,1.16,6)
        b.cone(u,4.67,v,.67,.56,0x38524f,0,6)
        light.ball(u,5,v,.13,cream)
        trunk(u,v,.45,4)
    }
    b.cone(pond.x,.532,pond.z,pond.r+1,.05,cream,1,44)
    b.cone(pond.x,.57,pond.z,pond.r,.03,winter?ice:0x5caaa6,1,44)
    for(let j=0;j<9;j++) b.box(pond.x-5+(j%3)*3,.603,pond.z-7+j*1.6,2+j%3,.02,.16,0xd7f3ff,0,.36)
    cottages.forEach(([x,z],i)=>{
        cottage(b,light,x,z,i,winter)
        solid(x,2.9,z,9.4,5,7.6)
    })
    for(const [x,z,h] of trees) {
        if(onRoad(x,z)) continue
        fir(b,x,eastHeight(x,z),z,h,winter && snowCover(x,z)>.45)
        trunk(x,z,.37,3)
    }
    // Groups of small stones, grass and snowdrifts define the verge without
    // blocking the driving line. Bake them into the village mesh.
    for(let i=0;i<54;i++){
        const x=83+(i*13.73)%34, sign=i%2?1:-1
        const z=trailZ(x)+sign*(5.8+3.2*(1+Math.sin(i*6.9)))
        const y=eastHeight(x,z)
        if(y<0 || trees.some(([u,v])=>Math.hypot(u-x,v-z)<1.2))continue
        const frozen=winter && snowCover(x,z)>.54
        if(frozen || i%4===0){
            const r=.19+.18*(1+Math.cos(i))
            b.ball(x,y-.04,z,r,frozen?0xf7fbff:0x938571)
            b.ball(x+.7*r,y,z+.61*r,r*.65,frozen?0xe2edf9:0xc0a488)
        }else{
            for(let k=-1;k<=1;k++)
                b.cone(x+.18*k,y+.16,z+.09*k,.12,.36+.13*Math.sin(k+i),k?0x6c983f:0xd2b94e,0,5)
        }
    }

    // Festoon lights frame the approach. Maintain clear headroom for the SU7.
    for(const x of [132]) {
        for(const z of [.3,11.7]){
            b.box(x,3,z,.26,5,.26,wood)
            b.ball(x,5.6,z,.26,cream)
            solid(x,2.9,z,.32,5,.32)
        }
        for(let j=0;j<22;j++) {
            const z=.3+11.4*j/21,y=4.58+.029*(z-6)**2
            b.box(x,y,z,.054,.061,.57,wood,0,0,-.058*(z-6))
            light.ball(x,y-.13,z,.12,j%3?0xffcf63:0xff6349)
        }
    }
    const {x,z}=plaza
    if(winter) {
        holidayTree(b,gold,x,z)
        for(let i=0;i<18;i++) {
            const a=i*Math.PI/9
            parcel(b,x+4.32*Math.cos(a),.65,z+4.32*Math.sin(a),.62+.4*(i%3)/2,i)
        }
        for(const [i,[gx,gz]] of gifts.entries()) {
            const gift=batch()
            parcel(gift,0,0,0,1.48,i)
            presents.push(gift.finish())
        }
        for(const [sx,sz] of [[130,26],[135,-49],[160,40],[143,-17]]) {
            b.ball(sx,1.36,sz,1.06,0xffffff)
            b.ball(sx,2.69,sz,.76,0xffffff)
            b.cone(sx,2.04,sz,.76,.22,red,1)
            b.cone(sx,3.33,sz,.88,.13,0x272336,1)
            b.cone(sx,3.65,sz,.56,.6,0x272336,1)
            for(const s of [-1,1]) b.ball(sx+s*.24,2.83,sz+.66,.082,0x292230)
            b.ball(sx,2.62,sz+.78,.137,0xff8122)
            trunk(sx,sz,.9,2.5)
        }
    } else fir(b,x,.55,z,12,false)
    trunk(x,z,winter?4.6:2.4,10)
    // Timber benches along the lake, with brass fasteners and stone feet.
    for(const x of [143,152]) {
        for(const s of [-1,1]){
            b.box(x+1.46*s,.85,-48,.36,.77,1.26,0x5c565b)
            b.box(x+1.46*s,1.6,-47.43,.19,1.38,.21,wood)
            light.ball(x+1.46*s,2.11,-47.56,.075,cream)
        }
        for(let j=0;j<3;j++) b.box(x,1.29,-48.45+.37*j,3.94,.16,.32,0xb66c3b)
        b.box(x,1.94,-47.49,3.95,.53,.16,0xad5d36)
        if(winter)b.box(x,2.26,-47.49,4,.12,.25,0xfffaff)
        solid(x,1.27,-48,3.9,1.55,1.32)
    }
    // Red postbox with a brass slot and raised flag.
    b.box(131,1.75,41,1.35,2.55,1.05,red)
    b.box(131,2.51,41.55,.94,.19,.1,0x452728)
    b.box(131,2.71,41.58,1.05,.11,.24,cream)
    b.box(131,3.1,41,1.59,.22,1.3,cream)
    b.box(131.73,2.99,41,.1,1.39,.11,wood)
    b.box(132.14,3.44,41,.8,.5,.1,red)
    solid(131,1.7,41,1.4,2.5,1.05)
    function drivable(surface) {
        const g=surface.finish()
        colliders.push({shape:'trimesh',category:'floor',parameters:[g.attributes.position.array,new Uint32Array(g.index.array)]})
        return g
    }
    return {land:drivable(land),shore:drivable(shore),houses:b.finish(),lights:light.finish(),
        ornaments:winter?gold.finish():null,presents,colliders}
}
