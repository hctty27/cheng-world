import {center,limit,half,width,depth} from './islands.js'
import { trees as firs, pond, cottages, islandSurface, plaza } from './festival/layout.js'
import { routes, onRoad } from './festival/town.js'
import { route, bridge } from './ridge.js'
import { classicManifest } from './manifest.ts'

// Both maps use the same north-up canvas. Cache the two lighting variants per world.
export function classicArtwork(land,trees,winter) {
    const cache = new Map()
    const {bounds,terrainSize,minimap} = classicManifest
    return image => {
        if(cache.has(image.src)) return cache.get(image.src)
        const night = image.src.endsWith(minimap.night)
        const canvas = document.createElement('canvas')
        canvas.width = bounds.width * 5
        canvas.height = bounds.depth * 5
        const ctx = canvas.getContext('2d')
        ctx.scale(5,5)
        ctx.translate(bounds.width/2-bounds.centerX,bounds.depth/2-bounds.centerZ)
        ctx.fillStyle = night ? '#0c1424' : '#151a2b'
        ctx.fillRect(-limit,-96,bounds.width,192)
        ctx.drawImage(image,-terrainSize/2,-terrainSize/2,terrainSize,terrainSize)
        const pos = land.attributes.position
        // Blend the relief samples on their own layer, leaving roads and roofs crisp.
        const relief=document.createElement('canvas')
        relief.width=width*5
        relief.height=depth*5
        const base=relief.getContext('2d')
        function startIsland(x){
            base.setTransform(5,0,0,5,-5*x,5*half)
            base.clearRect(x,-half,width,depth)
        }
        function finishIsland(x){
            ctx.save()
            ctx.filter='blur(4px)'
            ctx.shadowColor='#37ccc0'
            ctx.shadowBlur=18
            ctx.drawImage(relief,x,-half,width,depth)
            ctx.restore()
        }
        startIsland(-limit)
        // Feather the water around the island into the original sea artwork.
        const water = ctx.createRadialGradient(-center,0,20,-center,0,73)
        water.addColorStop(0,night?'#14445b':'#4eafa9')
        water.addColorStop(.74,night?'#12334d':'#29606b')
        water.addColorStop(1,'transparent')
        ctx.save()
        ctx.fillStyle = water
        ctx.fillRect(-limit,-half,width,depth)
        ctx.scale(-1,1)
        ctx.fillRect(-limit,-half,width,depth)
        ctx.restore()
        for(let i=0; i<pos.count; i++) {
            const y = pos.getY(i)
            if(y < -1.4) continue
            base.fillStyle = y<-.3 ? '#39919b' : y<.75 ? '#e9af68' : y<6 ? '#8d9d3c' : y<12 ? '#748031' : '#566a35'
            base.beginPath()
            base.arc(pos.getX(i),pos.getZ(i),.86,0,Math.PI*2)
            base.fill()
        }
        finishIsland(-limit)
        function canopy(x,z,r,leaf){
            disc(x+.65,z+.8,r*1.13,'#26153440')
            disc(x,z,r,'#333422')
            disc(x,z-.18,r*.93,leaf)
            disc(x-r*.26,z-r*.4,r*.42,'#fff6b53d')
        }
        for(const tree of trees) {
            canopy(tree.x,tree.z,1.6*tree.scale,{oak:'#668031',cherry:'#f48383',birch:'#d36b36'}[tree.species])
        }
        // The lookout and mill are useful landmarks even with labels hidden.
        ctx.fillStyle='#a77247'
        ctx.fillRect(-170.7,12.4,8,9.2)
        disc(-166.7,15,2.4,'#ffb543')
        disc(-166.7,19,1.2,'#ff692e')
        disc(-163.4,-27.09,2.25,'#ab362d')
        for(let i=0;i<4;i++){
            const a=i*Math.PI/2+.45
            path([{x:-163.4,z:-27.09},{x:-163.4+3.5*Math.cos(a),z:-27.09+3.5*Math.sin(a)}],.92,'#fff6d1')
        }
        if(night) {
            ctx.fillStyle = '#10163788'
            ctx.fillRect(-limit,-half,width,depth)
        }
        function path(points,width,color) {
            ctx.beginPath()
            for(const p of points) ctx.lineTo(p.x,p.z)
            ctx.lineWidth = width
            ctx.lineJoin = 'round'
            ctx.strokeStyle = color
            ctx.stroke()
        }
        const road = route.map(row=>row.p)
        path(road,8.2,night ? '#ba925e' : '#ffdb94')
        path(road,7.4,night ? '#252331' : '#514049')
        const link = bridge.map(row=>row.p)
        path(link,8.2,night ? '#ba925e' : '#ffdb94')
        const asphalt = night ? '#252331' : '#514049'
        ctx.beginPath()
        for(const direction of [1,-1]) {
            for(const {p,side,width} of direction>0 ? bridge : bridge.slice().reverse())
                ctx.lineTo(p.x+direction*width*side.x,p.z+direction*width*side.z)
        }
        ctx.closePath()
        ctx.fillStyle = asphalt
        ctx.fill()
        // Tiny lamp markers make the crossing easy to spot on the night map.
        for(let i=30;i<bridge.length-23;i+=24) {
            const {p,side} = bridge[i]
            for(const sign of [-1,1]) {
                ctx.beginPath()
                ctx.fillStyle = night ? '#ffcc6c' : '#b54f2e'
                ctx.arc(p.x+side.x*sign*4,p.z+side.z*sign*4,.77,0,Math.PI*2)
                ctx.fill()
            }
        }
        function disc(x,z,r,color) {
            ctx.beginPath()
            ctx.arc(x,z,r,0,Math.PI*2)
            ctx.fillStyle=color
            ctx.fill()
        }
        startIsland(96)
        for(let x=96;x<=limit;x++) for(let z=-half;z<=half;z++) {
            const y=islandSurface(x,z)
            if(y< -1.4) continue
            base.fillStyle=y<-.3?'#39919b':y<.2?'#e9af68':winter?'#d8e7f1':'#98ae51'
            base.fillRect(x-.6,z-.6,1.2,1.2)
        }
        finishIsland(96)
        for(const [x,z,h] of firs) if(!onRoad(x,z)){
            canopy(x,z,h*.4,'#236952')
            if(winter)disc(x-.22,z-.3,h*.24,'#f8fcff')
        }
        ctx.lineCap='round'
        for(const [width,tint] of [[8,'#fff1ce'],[7,'#ac7966'],[5.7,'#c6997d']]){
            for(const points of routes) path(points.map(([x,z])=>({x,z})),width,tint)
        }
        ctx.lineCap='butt'
        disc(pond.x,pond.z,pond.r+.95,'#fff5d9')
        const lake=ctx.createRadialGradient(pond.x,pond.z,1,pond.x,pond.z,pond.r)
        lake.addColorStop(0,'#3888a4')
        lake.addColorStop(1,'#85d8da')
        disc(pond.x,pond.z,pond.r,lake)
        for(let i=0;i<7;i++){
            const x=pond.x+Math.sin(i*4)*6,z=pond.z+i*2-6
            path([{x:x-1.7,z},{x:x+1,z:z-.5}],.46,'#d7f7ff')
        }
        for(const [x,z] of cottages) {
            ctx.fillStyle='#502e3955'
            ctx.fillRect(x-4,z-3,10.5,9)
            ctx.fillStyle='#863b36'
            ctx.fillRect(x-5,z-4,10,8)
            ctx.fillStyle=winter?'#fffaf2':'#d98554'
            ctx.fillRect(x-5,z-4,5,7.5)
            ctx.fillStyle=winter?'#a5bfd1':'#a5513c'
            ctx.fillRect(x,z-4,5,7.5)
            ctx.fillStyle='#864539'
            ctx.fillRect(x+2,z-2,1.6,1.6)
            for(const s of [-1,1]) disc(x+s*2.8,z+4,.72,'#ffbe57')
        }
        disc(plaza.x,plaza.z,15.8,'#fff5d9')
        disc(plaza.x,plaza.z,15.3,'#b34e40')
        for(let i=0;i<32;i++){
            const a=i*Math.PI/16
            disc(plaza.x+14*Math.cos(a),plaza.z+14*Math.sin(a),.46,'#ffe693')
        }
        disc(plaza.x,plaza.z,12.8,'#fff5d9')
        disc(plaza.x,plaza.z,12.3,'#dba778')
        disc(plaza.x,plaza.z,6.7,'#a53331')
        canopy(plaza.x,plaza.z,5.5,'#225b44')

        if(night) {
            ctx.fillStyle='#10163788'
            ctx.fillRect(96,-half,width,depth)
        }
        disc(plaza.x,plaza.z,2,'#ffe376')
        const east=[{x:78,z:6},{x:124,z:6}]
        path(east,9,'#e69754')
        path(east,8,asphalt)
        for(let x=86;x<=118;x+=8) for(const z of [1.7,10.3]) disc(x,z,.95,"#ffce66")
        ctx.setLineDash([2.5,3.5])
        path(east,.45,'#ffd076')
        path(road,.45,'#ffd076')
        path(link.slice(9,-9),.45,'#ffd076')
        cache.set(image.src,canvas)
        return canvas
    }
}
