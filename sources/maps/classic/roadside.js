import {eastHeight,trailZ} from './festival/layout.js'
import { DodecahedronGeometry, Object3D, Vector3 } from 'three/webgpu'
import { islandHeight, nearestRoad, route } from './ridge.js'

// Move old shoreline plants out of the new junction before building the foliage batches.
export function dressVerge(resources) {
    for(const key of ['birchTreesReferencesModel','cherryTreesReferencesModel','oakTreesReferencesModel',
        'bushesReferences','flowersReferencesModel']) {
        for(const marker of resources[key].scene.children) {
            const {x,z} = marker.position
            if(x>=76 && Math.abs(z-trailZ(x))<6.5) {
                marker.position.z = trailZ(x)+(z<trailZ(x)?-1:1)*(6.6+.7*Math.cos(x+z))
                marker.updateMatrixWorld()
            }
            if(x>-42 || x < -90 || Math.abs(z)>20 || nearestRoad(x,z).margin>1.6) continue
            // Scatter displaced plants instead of lining them up along the kerb.
            const t=.5+.5*Math.sin(3*x+z)
            marker.position.x = -48-5*t
            marker.position.z = z < -7 ? -15.8-2*t : 1.6+2*t
            marker.updateMatrixWorld()
        }
    }

    // Repeat native flower groups on the bends, stopping before the snow.
    for(const [x,z] of [[-103,7],[-98,-7],[-101,10],[-105,-9],[84,15],[88,0],[91,17],[98,1],[101,18]]) {
        for(let j=0;j<4;j++) {
            const u=x+1.5*Math.sin(4*j+x),v=z+Math.cos(j*3.7+z)
            const y=x<0?islandHeight(u,v):eastHeight(u,v)
            if(y<0 || (x<0?nearestRoad(u,v).margin<1.25:Math.abs(v-trailZ(u))<5.4))continue
            const marker=new Object3D()
            marker.position.set(u,y+(j===0 ? .68 : .37),v)
            marker.scale.setScalar(.75+.22*Math.sin(u))
            marker.updateMatrixWorld()
            resources[j===0?'bushesReferences':'flowersReferencesModel'].scene.add(marker)
        }
    }

    // Use original flower and shrub assets in small groups along the more level banks.
    for(let i=4; i<route.length; i+=5) {
        const {p,side,width} = route[i]
        const center = p.clone().addScaledVector(side,i%2 ? width+2.65 : -6.7)
        const {x,z} = center
        const y = islandHeight(x,z)
        if(y<.65 || nearestRoad(x,z).margin<2 || Math.abs(islandHeight(x+1,z)-y)>.28) continue
        const shrub = i%3===0
        const marker = new Object3D()
        marker.position.set(x,y+(shrub ? .75 : .4),z)
        if(shrub) marker.scale.setScalar(1.05+.2*Math.sin(i))
        marker.updateMatrixWorld()
        resources[shrub?'bushesReferences':'flowersReferencesModel'].scene.add(marker)
    }
}

export function dressSlopes(trim,block,colliders) {
    const stone = new DodecahedronGeometry(1)
    const pos = stone.attributes.position
    const tones = [0x927269,0xae8574,0x856963,0xc29278]
    const v = new Vector3(), up = new Vector3(0,1,0)
    for(let i=0; i<route.length; i+=3) {
        const {p,side,width} = route[i]
        const sign = i%2 ? 1 : -1
        const anchor = p.clone().addScaledVector(side,sign*(width+3.9+1.6*Math.sin(i)))
        const {x,z} = anchor
        const y = islandHeight(x,z)
        if(y<.5 || nearestRoad(x,z).margin<2.1 || Math.abs(y-p.y)<.45 && i%12) continue
        const radius = Math.min(1.7,.5+Math.abs(y-p.y)*.57)
        const points = []
        for(let j=0;j<pos.count;j++) {
            v.fromBufferAttribute(pos,j).applyAxisAngle(up,i)
            points.push(new Vector3(x+v.x*radius,y+v.y*radius*.82,z+v.z*radius*.88))
        }
        trim.triangles(points,tones[i%4])
        if(radius>1) colliders.push({shape:'ball',position:new Vector3(x,y,z),parameters:[radius*.78]})
    }
    stone.dispose()

    // Two-way arrow at the junction opposite the bridge, outside the traffic lanes.
    const axisZ = new Vector3(0,0,1)
    const at = (z,y,x=0) => new Vector3(-118.3+x,1.4+y,z)
    for(const z of [-1.08,1.08]) {
        block(at(z,.75),axisZ,.17,2.1,.17,0x583e33)
        colliders.push({shape:'cylinder',position:at(z,.75),parameters:[1,.1]})
    }
    block(at(0,1.62),axisZ,3.18,1.24,.17,0x493435)
    block(at(0,1.62,.1),axisZ,3.04,1.09,.06,0xffc246)
    block(at(0,1.62,.15),axisZ,2.36,.16,.03,0x332d38)
    for(const sign of [-1,1]) {
        for(const dy of [-.39,.39]) {
            trim.quad(at(.68*sign,1.62+dy,.17),at(1.02*sign,1.62+dy,.17),
                at(1.02*sign,1.62,.17),at(1.36*sign,1.62,.17),0x332d38)
        }
    }

    // A chevron on the outside of each tight bend faces the incoming lane.
    for(let i=8;i<route.length-8;i+=6) {
        const {p,side,width} = route[i]
        const turn = route[i+4].p.clone().add(route[i-4].p).addScaledVector(p,-2).dot(side)
        if(Math.abs(turn)<.54) continue
        const sign = Math.sign(turn)
        const base = p.clone().addScaledVector(side,sign<0 ? width+.54 : -4.54)
        const axis = side.clone().applyAxisAngle(up,sign*.38)
        const normal = new Vector3(-axis.z,0,axis.x)
        const point = (x,y,d=0) => base.clone().addScaledVector(axis,x).addScaledVector(up,y).addScaledVector(normal,d)
        block(point(0,.55),axis,.12,2.1,.12,0x59473e)
        block(point(0,1.5),axis,1.13,1.1,.1,0xffc24b)
        for(const face of [-.062,.062]) {
            for(const dy of [-.43,.43]) {
                trim.quad(point(-.35*sign,1.5+dy,face),point(-.02*sign,1.5+dy,face),
                    point(.05*sign,1.5,face),point(.38*sign,1.5,face),0x382f35)
            }
        }
    }
}

// Timber lookout over the lake, followed by a short open-sided mountain gallery.
export function dressPass(trim,lamps,block,colliders) {
    const axis=new Vector3(1,0,0)
    const at=(x,y,z)=>new Vector3(-166.7+x,14.12+y,17+z)
    for(let i=-5;i<=5;i++) block(at(0,0,i*.86),axis,8,.28,.83,0xa36240)
    for(const x of [-3.6,3.6]) for(const z of [-4,0,4])
        block(at(x,-5,z),axis,.42,10.2,.42,0x643831)
    // A low rail at the drop, with lanterns either side of the tent.
    for(const z of [-4,0,4]) {
        block(at(3.68,.77,z),axis,.23,1.35,.23,0x694033)
        block(at(3.68,1.47,z),axis,.36,.15,.36,0xf6c37e)
        if(z!==0) {
            block(at(3.68,1.8,z),axis,.36,.56,.36,0xffbb58,lamps)
            block(at(3.68,2.14,z),axis,.55,.13,.55,0x463735)
        }
    }
    for(const h of [.55,1.23])block(at(3.68,h,0),axis,.17,.16,8,0xb37b4c)
    colliders.push({shape:'cuboid',position:at(3.68,.77,0),parameters:[.12,.67,4]})
    colliders.push({shape:'cuboid',position:at(0,-.04,0),parameters:[4,.18,4.72]})
    for(const sign of [-1,1]) {
        trim.quad(at(-2,.14,-2+sign*2),at(2,.14,-2+sign*2),at(-2,2.6,-2),at(2,2.6,-2),0xff993a)
        trim.triangles([at(2*sign,.14,-4),at(2*sign,.14,0),at(2*sign,2.6,-2)],0xffd684)
    }
    trim.triangles([at(-2.01,.14,-3),at(-2.01,.14,-1),at(-2.01,2.3,-2)],0x4c3638)
    colliders.push({shape:'cuboid',position:at(0,1,-2),parameters:[2,1,2]})
    for(let i=0;i<8;i++){
        const a=i*Math.PI/4
        block(at(Math.sin(a),.32,2+Math.cos(a)),axis,.62,.34,.58,0x615057)
        block(at(.4*Math.sin(a),.55,2+.4*Math.cos(a)),axis,.42,.6+.34*Math.cos(3*a),.4,0xff8526,lamps)
    }
    block(at(0,.86,2),axis,.48,1.38,.48,0xffdc59,lamps)
    for(let i=83;i<=95;i+=4) {
        const {p,side}=route[i]
        for(const sign of [-1,1]) {
            const post=p.clone().addScaledVector(side,sign*4.7)
            block(post.clone().add(new Vector3(0,1.6,0)),side,.84,6,.9,0x735549)
            block(post.clone().add(new Vector3(0,4.3,0)),side,1.65,.84,1.1,0xbd9062)
            block(post.clone().add(new Vector3(0,3,0)),side,1,.24,1,0xffcf6b,lamps)
        }
        block(p.clone().add(new Vector3(0,4.96,0)),side,10.6,.56,1.18,0x634844)
    }
    // Follow the hillside so the cascade meets the lake at the waterline.
    for(let i=0;i<48;i++) {
        const point=(i,j)=> {
            const x=-149+j*.59,z=5+i*.28
            return new Vector3(x,Math.max(-.34,islandHeight(x,z)+.24),z)
        }
        for(let j=-3;j<3;j++) trim.quad(point(i,j),point(i,j+1),point(i+1,j),point(i+1,j+1),
            i%9===0?0xecfcff:j%2?0x48c8d9:0x85dfee)
    }
}
