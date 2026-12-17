import {center,half,limit} from '../islands.js'
// Coordinates in the same world as the original 192-unit heightfield.
export const destinations = {
    town:{x:135,z:6,yaw:0}, lake:{x:150,z:-55,yaw:Math.PI/2}, post:{x:126,z:50,yaw:Math.PI/2}
}
export const plaza = {x:150,z:6}
export const pond = {x:151,z:-63,r:13}
export const gifts = [[141,0],[125,-27],[126,-62],[159,-60],[172,24],[157,62],[127,44]]
export const cottages = [[111,-35],[139,-38],[125,-74],[172,-48],[177,-15],[180,35],[145,73],[137,34],[116,61]]
export const trees = [[94,-4,4.6],[97,-7,5.4],[92,19,5.3],[96,22,3.8],[99,20,4.4],[113,-12,5],[130,-13,4],[134,-17,6],[159,-19,5],[163,-14,4],[159,29,6],[164,34,4],[133,58,5],[138,61,4],[112,23,6],[116,20,4],[135,22,4]]
for(let i=0;i<160;i++){
    const x=center+Math.cos(i*2.4)*(33+Math.sin(i*13)*7)
    const z=Math.sin(i*2.4)*(72+Math.cos(i*7)*11)
    if(Math.abs(z-6)<10 || coast(x,z)<.26 || Math.hypot(x-pond.x,z-pond.z)<17 ||
        [...gifts,...cottages,...trees].some(([a,b])=>Math.hypot(a-x,b-z)<7)) continue
    trees.push([x,z,3.4+1.9*(1+Math.sin(i*4))])
}
export function coast(x,z) {
    return 1-((x-center)/44)**6-(z/90)**6+.1*Math.cos(.19*x+.2*z)+.08*Math.sin(.3*z)
}
// Regrade a broad section of the east coast. The two terrain meshes use
// identical samples at x=96, including along the shallow edges of the beach.
function smooth(value) {
    const t=Math.max(0,Math.min(1,value))
    return t*t*(3-2*t)
}
export function eastHeight(x,z) {
    if(x<78 || x>limit || Math.abs(z)>half) return 0
    const island=-1.55+2.05*smooth(coast(x,z)/.25)
    if(x>=116) return island
    const spread=smooth((x-78)/25)
    const beach=smooth((17+23*spread+1.4*Math.sin(x*.34)-Math.abs(z-11))/7)
    const grade=.025+.475*smooth((x-78)/22)
    return Math.max(island,-1.55+(grade+1.55)*beach)
}
export function trailZ(x) {
    return 6+2.2*Math.sin(Math.PI*Math.max(0,Math.min(1,(x-78)/46)))**2
}
