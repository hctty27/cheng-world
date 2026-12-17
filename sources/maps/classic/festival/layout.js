// Coordinates in the same world as the original 192-unit heightfield.
export const destinations = {
    town:{x:177,z:8,yaw:0}, lake:{x:230,z:-42,yaw:Math.PI/2}, post:{x:152,z:44,yaw:Math.PI/2}
}
export const plaza = {x:191,z:6}
export const pond = {x:229,z:-54,r:17}
export const gifts = [[181,1],[142,-26],[190,-51],[239,-47],[247,19],[222,56],[152,38]]
export const cottages = [[147,-36],[167,-39],[191,-63],[255,-19],[255,15],[237,49],[209,60],[150,29],[138,51]]
export const trees = []
for(let i=0;i<160;i++){
    const x=192+Math.cos(i*2.4)*(66+Math.sin(i*13)*12)
    const z=Math.sin(i*2.4)*(67+Math.cos(i*7)*10)
    if(Math.abs(z-6)<10 || coast(x,z)<.26 || Math.hypot(x-pond.x,z-pond.z)<20 ||
        [...gifts,...cottages,...trees].some(([a,b])=>Math.hypot(a-x,b-z)<7)) continue
    trees.push([x,z,3.4+1.9*(1+Math.sin(i*4))])
}
export function coast(x,z) {
    return 1-((x-192)/90)**6-(z/90)**6+.1*Math.cos(.19*x+.2*z)+.08*Math.sin(.3*z)
}
export function eastHeight(x,z) {
    if(x<78 || x>288 || Math.abs(z)>96) return 0
    if(x<=124 && Math.abs(z-6)<=4.5) {
        const t=(x-78)/46
        return .04+.46*t+1.25*Math.sin(t*Math.PI)**2
    }
    return islandSurface(x,z)
}
export function islandSurface(x,z) {
    const t=Math.max(0,Math.min(1,coast(x,z)/.25))
    return -1.55+2.05*t*t*(3-2*t)
}
