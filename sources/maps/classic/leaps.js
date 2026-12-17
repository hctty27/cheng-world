// The shore itself is the take-off. No physical surface spans either channel.
export const jumps=[{sign:-1,z:17},{sign:1,z:6}]
export function lipHeight(d,offset){
    const edge=Math.max(0,Math.min(1,(6-Math.abs(offset))/2))
    return .018+1.32*((d-73)/11)**2*edge
}

export function crestHeight({x,z}) {
    const d=Math.abs(x)
    if(d<73||d>84)return 0
    const offset=z-(x<0?17:6)
    return Math.abs(offset)>6?0:lipHeight(d,offset)
}

export function buildCrests(surface) {
    for(const {sign,z} of jumps){
        const start=surface.vertexCount
        for(let j=0;j<=12;j++)for(let i=0;i<=11;i++){
            const d=sign<0?84-i:73+i,v=j-6
            surface.point({x:sign*d,y:lipHeight(d,v),z:z+v},
                Math.abs(v)>4?0x98ac42:Math.abs(v)===4?0xd29c58:d>81?0xf3c982:0xdfad68)
            const k=start+j*12+i
            if(i&&j)surface.join(k-13,k-1,k-12,k)
        }
        // Close the exposed end down to the seabed.
        for(let v=-6;v<6;v++){
            const face=(offset,y)=>({x:sign*84,y,z:z+offset})
            surface.quad(face(v,lipHeight(84,v)),face(v+1,lipHeight(84,v+1)),
                face(v,-1.55),face(v+1,-1.55),v%3===0?0xba7748:0xc88755)
        }
    }
}

// Carry the driver's heading through the jump. The impulse is only applied
// on crossing the lip, after grounded acceleration, once per approach.
export function launch(car,player) {
    const {x,z,y}=car.position
    const sign=Math.sign(x)
    if(Math.abs(x)<82 || sign*car.previousPosition.x>=82 || Math.abs(x)>84 ||
       Math.abs(z-(sign<0?17:6))>3.6 || y<.8 || y>3.8 || car.upward.y<.7 ||
       car.forward.x*sign<.88 || player.accelerating<=0) return
    const body=car.chassis.physical.body, v=body.linvel()
    if(sign*v.x<5 || Math.abs(v.z)>7)return
    const speed=Math.min(25,Math.max(21,Math.abs(v.x)))
    const vertical=sign<0?5.55:5.1
    body.setLinvel({x:sign*speed,y:vertical,z:v.z},true)
    body.setAngvel({x:0,y:0,z:0},true)
}
