import {center,half,limit} from '../islands.js'
// Coordinates in the same world as the original 192-unit heightfield.
export const destinations = {
    town:{x:135,z:6,yaw:0}, lake:{x:150,z:-55,yaw:Math.PI/2}, post:{x:126,z:50,yaw:Math.PI/2}
}
export const plaza = {x:150,z:6}
export const pond = {x:151,z:-63,r:13}
export const gifts = [[141,0],[125,-27],[126,-62],[159,-60],[172,24],[157,62],[127,44]]
export const cottages = [[111,-35],[139,-38],[125,-74],[172,-48],[177,-15],[180,35],[145,73],[137,34],[116,61]]
// Same deciduous species as on the mainland, thinning out among the firs.
export const grove = [
    [103,-3,'birch',.85],[107,16,'oak',.74]
]
export const trees = [[113,-12,5],[130,-13,4],[134,-17,6],[159,-19,5],[163,-14,4],[159,29,6],[164,34,4],[133,58,5],[138,61,4],[112,23,6],[116,20,4],[135,22,4]]
for(let i=0;i<160;i++){
    const x=center+Math.cos(i*2.4)*(33+Math.sin(i*13)*7)
    const z=Math.sin(i*2.4)*(72+Math.cos(i*7)*11)
    if(Math.abs(z-6)<10 || coast(x,z)<.26 || Math.hypot(x-pond.x,z-pond.z)<17 ||
        [...gifts,...cottages,...grove,...trees].some(([a,b])=>Math.hypot(a-x,b-z)<7)) continue
    trees.push([x,z,3.4+1.9*(1+Math.sin(i*4))])
}
export function coast(x,z) {
    return 1-((x-center)/44)**6-(z/90)**6+.1*Math.cos(.19*x+.2*z)+.08*Math.sin(.3*z)
}
function smooth(value) {
    const t=Math.max(0,Math.min(1,value))
    return t*t*(3-2*t)
}
export function eastHeight(x,z) {
    if(x<96 || x>limit || Math.abs(z)>half) return 0
    const beach=smooth((x-96)/9)*(1-smooth((Math.abs(z-6)-6)/6))
    return -1.55+2.05*Math.max(beach,smooth(coast(x,z)/.25))
}
export function trailZ(x) {
    const t=Math.max(0,Math.min(1,(x-100)/24))
    return 6+Math.sin(Math.PI*t)**2*(1.1+3.1*Math.cos(Math.PI*(t-.19)))
}

// Drive the ground, tree caps, snowfall and map with the same patchy snow line.
export function snowCover(x,z) {
    const drift=4*Math.sin(.24*z+.07*x)+2*Math.sin(.51*x+.39*z)+1.3*Math.cos(.65*z-.14*x)
    const distance=x-112+drift+Math.max(0,Math.abs(z)-25)*.55
    return smooth((distance+10)/20)
}

function blend(a,b,t) {
    const channel=shift=>Math.round(((a>>shift)&255)*(1-t)+((b>>shift)&255)*t)
    return (channel(16)<<16)|(channel(8)<<8)|channel(0)
}

// Fillet between the meadow trail and the first village crossroads.
export const mouth=Array.from({length:17},(_,i)=>{
    const a=i*Math.PI/32
    const x=116.58+5*Math.sin(a)
    return {x,z:trailZ(x),radius:3.42+5*(1-Math.cos(a))}
})

export function meadowTint(x,z,y,winter,mini=false) {
    const noise=.5+.23*Math.sin(.41*x+.3*z)+.17*Math.cos(.75*z-.37*x)+.1*Math.sin(x*1.67+z*1.25)
    const moss=blend(mini?0x829435:0x8aaf3c,mini?0xb2b553:0xb3c855,noise)
    const snow=winter?snowCover(x,z):0
    const grass=blend(moss,blend(0xc4d8e7,0xf0f6fb,noise),snow)
    const bank=blend(0xf4bb74,grass,smooth((y+.23)/.25))
    if(x>125)return bank
    const offset=Math.abs(z-trailZ(x))
    const apron=2.6*smooth((x-115)/10)
    const edge=smooth((4.6+apron-offset+.4*noise)/1.9)*smooth((x-104)/9)
    const earth=blend(0xbf8a51,0xe9bb7b,noise)
    const paving=mini?0xc6997d:winter?0xa09397:0xc88b5b
    return blend(bank,blend(earth,paving,smooth((x-104)/18)),edge)
}
