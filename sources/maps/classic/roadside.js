import { DodecahedronGeometry, Object3D, Vector3 } from 'three/webgpu'
import { islandHeight, nearestRoad, route } from './ridge.js'

// Move old shoreline plants out of the new junction before building the foliage batches.
export function dressVerge(resources) {
    for(const key of ['birchTreesReferencesModel','cherryTreesReferencesModel','oakTreesReferencesModel',
        'bushesReferences','flowersReferencesModel']) {
        for(const marker of resources[key].scene.children) {
            const {x,z} = marker.position
            if(x>-42 || x < -90 || Math.abs(z)>20 || nearestRoad(x,z).margin>1.6) continue
            marker.position.z = z < -7 ? -15.8 : 1.6
            if(x < -57) marker.position.x = -54
            marker.updateMatrixWorld()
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
