import {BoxGeometry, CylinderGeometry, DodecahedronGeometry, BufferGeometry, Float32BufferAttribute,
    Color, Vector3, Matrix4, Quaternion, Euler} from 'three/webgpu'

// Bake repeated shapes into indexed batches, keeping one material for each lighting mode.
const cube = new BoxGeometry(), orb = new DodecahedronGeometry(.5)
const cones = new Map()
const p = new Vector3(), q = new Quaternion(), transform = new Matrix4(), tint = new Color()
export function batch() {
    const positions=[], colors=[], indices=[]
    function point(x,y,z,color) {
        positions.push(x,y,z)
        tint.setHex(color).toArray(colors,colors.length)
    }
    function append(shape,x,y,z,w,h,d,color,rz=0,ry=0,rx=0) {
        q.setFromEuler(new Euler(rx,ry,rz,'YXZ'))
        transform.compose(p.set(x,y,z),q,new Vector3(w,h,d))
        const start=positions.length/3, vertices=shape.attributes.position
        for(let i=0;i<vertices.count;i++) {
            p.fromBufferAttribute(vertices,i).applyMatrix4(transform)
            point(p.x,p.y,p.z,color)
        }
        if(shape.index) for(const i of shape.index.array) indices.push(start+i)
        else for(let i=0;i<vertices.count;i++) indices.push(start+i)
    }
    return {
        point, indices,
        get vertexCount(){return positions.length/3},
        box(...args) { append(cube,...args) },
        ball(x,y,z,r,color) { append(orb,x,y,z,r*2,r*2,r*2,color) },
        cone(x,y,z,r,h,color,ratio=0,n=10) {
            const key=ratio+'-'+n
            if(!cones.has(key)) cones.set(key,new CylinderGeometry(ratio,1,1,n))
            append(cones.get(key),x,y,z,r,h,r,color)
        },
        finish() {
            const geometry=new BufferGeometry()
            geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
            geometry.setAttribute('ridgeTint',new Float32BufferAttribute(colors,3))
            geometry.setIndex(indices)
            geometry.computeVertexNormals()
            return geometry
        }
    }
}

const cream=0xffefd2, red=0xbf3437, wood=0x743c2b, pine=0x145648, snow=0xf5fbff
export function fir(b,x,y,z,h,winter) {
    b.cone(x,y+h*.21,z,h*.053,h*.42,wood,.8,7)
    for(let i=0;i<3;i++) {
        const radius=h*(.29-.047*i), cy=y+h*(.37+.192*i)
        b.cone(x,cy,z,radius,h*.48,i%2?0x227760:pine,.05,8)
        if(winter) b.cone(x,cy+h*.055,z,radius*.94,h*.435,snow,.025,8)
    }
}
export function cottage(b,lit,x,z,i,winter) {
    const paint=[0x9f3735,0x296b62,0xa4542b,0x40517a][i%4]
    const roof=winter?snow:0x804532
    b.box(x,2.55,z,9,4.3,7,paint)
    b.box(x,.72,z,9.45,.62,7.35,0x795754)
    for(const sign of [-1,1]) {
        b.box(x+sign*2.55,5.7,z,6.22,.48,8.7,wood,-sign*.53)
        b.box(x+sign*2.55,6,z,6.18,.32,8.65,roof,-sign*.53)
        b.box(x+sign*4.42,2.61,z,.31,4.1,7.22,wood)
        const face=z+sign*3.56
        for(let j=0;j<9;j++) b.box(x,4.77+j*.27,face,8.6-j*.95,.28,.16,wood)
        b.box(x,2,face,1.68,3,.26,wood)
        b.box(x,2.1,face+sign*.15,1.35,2.9,.12,paint)
        lit.ball(x+.39,2,face+sign*.27,.105,0xffc157)
        for(const s of [-1,1]) {
            const wx=x+s*2.72
            b.box(wx,2.76,face,1.9,1.99,.24,wood)
            lit.box(wx,2.76,face+sign*.14,1.59,1.62,.09,0xffbf54)
            b.box(wx,2.76,face+sign*.22,.12,1.78,.1,wood)
            b.box(wx,2.76,face+sign*.22,1.76,.12,.1,wood)
            b.box(wx,1.74,face,2.2,.18,.64,cream)
        }
        if(winter) {
            for(let j=-6;j<=6;j++) lit.ball(x+j*.63,4.32+.012*j*j,face+sign*.24,.106,j%2?0xffc147:0xff5349)
            for(let j=0;j<12;j++) b.ball(x+.56*Math.cos(j*.524),5.5+.56*Math.sin(j*.524),face+sign*.25,.22,pine)
            b.ball(x,4.91,face+sign*.44,.23,red)
        }
    }
    b.box(x+2.8,6.65,z-1.8,1,3,1,0x954535)
    b.box(x+2.8,8.13,z-1.8,1.27,.31,1.26,roof)
}
export function holidayTree(b,lights,x,z) {
    const gold=0xffc154, ornaments=[red,gold,0x4e9eca,0xff6669,0xffeed1]
    b.cone(x,1.6,z,.68,2.5,wood,.78)
    b.cone(x,.81,z,3.7,.65,red,.99,28)
    b.cone(x,1.17,z,3.8,.14,gold,1,28)
    for(let k=0;k<6;k++) {
        const r=4.45-k*.56, y=2+k*1.81
        b.cone(x,y+1.66,z,r,3.45,k%2?0x19644b:0x144e3e,.08,14)
        for(let i=0;i<14;i++) {
            const angle=(i+k*.5)*Math.PI/7
            const cx=x+Math.cos(angle)*r*.76,cz=z+Math.sin(angle)*r*.76
            b.cone(cx,y+.65,cz,r*.27,1.88,i%2?0x207353:0x268361,.03,6)
            b.cone(cx,y+1.16,cz,r*.165,1.08,snow,.04,6)
            const a=angle+.11
            b.ball(x+r*.981*Math.cos(a),y-.08,z+r*.981*Math.sin(a),.21,ornaments[(i+k)%5])
        }
        for(let j=0;j<60;j++) {
            const a=j*Math.PI/30, radius=r*(.94+.06*Math.cos(5*a))
            lights.ball(x+radius*Math.cos(a),y+.19-.26*Math.cos(5*a),z+radius*Math.sin(a),.089,j%3?gold:cream)
        }
    }
    for(let i=0;i<5;i++) {
        const a=2*Math.PI*i/5
        lights.box(x-.44*Math.sin(a),14.43+.44*Math.cos(a),z,.43,1.34,.31,0xffd454,a)
    }
    lights.ball(x,14.43,z,.46,0xffed89)
}
export function parcel(b,x,y,z,s,i) {
    const color=[0xd53544,0x0c9180,0x3567be,0x9d4882][i%4], ribbon=i%2?cream:0xffcb50
    b.box(x,y+s*.48,z,s,s*.94,s,color)
    b.box(x,y+s*.89,z,s*1.08,.2*s,s*1.08,color)
    b.box(x,y+s*.5,z,.17*s,s*1.02,s*1.1,ribbon)
    b.box(x,y+s*.5,z,s*1.1,s*1.02,.17*s,ribbon)
    for(const sign of [-1,1]) b.box(x+sign*s*.17,y+s*1.11,z,s*.36,s*.14,s*.2,ribbon,sign*.56)
}
