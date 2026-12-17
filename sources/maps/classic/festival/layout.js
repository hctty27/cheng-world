import {center,half,limit} from '../islands.js'
// Coordinates in the same world as the original 192-unit heightfield.
export const destinations = {
    town:{x:151,z:7,yaw:0}, lake:{x:193,z:-30,yaw:Math.PI/2}, post:{x:138,z:37,yaw:Math.PI/2}
}
export const plaza = {x:166,z:6}
export const pond = {x:193,z:-38,r:12}
export const gifts = [[157,0],[128,-19],[163,-38],[200,-35],[205,13],[184,39],[140,31]]
export const cottages = [[130,-29],[145,-29],[164,-48],[211,-12],[212,18],[198,38],[165,49],[141,21],[127,47]]
export const trees = [[135,-6,5],[139,-9,4],[145,-5,6],[155,-13,4.5],[186,-6,6],[190,-4,4],[194,-9,5],[174,30,5],[178,32,4],[159,29,4],[113,24,6],[117,21,4],[192,14,4],[133,17,4]]
for(let i=0;i<160;i++){
    const x=center+Math.cos(i*2.4)*(46+Math.sin(i*13)*9)
    const z=Math.sin(i*2.4)*(47+Math.cos(i*7)*8)
    if(Math.abs(z-6)<10 || coast(x,z)<.26 || Math.hypot(x-pond.x,z-pond.z)<15 ||
        [...gifts,...cottages,...trees].some(([a,b])=>Math.hypot(a-x,b-z)<7)) continue
    trees.push([x,z,3.4+1.9*(1+Math.sin(i*4))])
}
export function coast(x,z) {
    return 1-((x-center)/63)**6-(z/63)**6+.1*Math.cos(.19*x+.2*z)+.08*Math.sin(.3*z)
}
export function eastHeight(x,z) {
    if(x<78 || x>limit || Math.abs(z)>half) return 0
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
