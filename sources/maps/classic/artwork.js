import {center,limit,half,side,step} from './islands.js'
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
        ctx.fillStyle = night ? '#0c1424' : '#162738'
        ctx.fillRect(-limit,-96,bounds.width,192)
        ctx.drawImage(image,-terrainSize/2,-terrainSize/2,terrainSize,terrainSize)
        const pos = land.attributes.position
        // Feather the water around the island into the original sea artwork.
        const water = ctx.createRadialGradient(-center,0,20,-center,0,73)
        water.addColorStop(0,night?'#14445b':'#4eafa9')
        water.addColorStop(.74,night?'#12334d':'#29606b')
        water.addColorStop(1,'transparent')
        ctx.save()
        ctx.fillStyle = water
        ctx.fillRect(-limit,-half,side,side)
        ctx.scale(-1,1)
        ctx.fillRect(-limit,-half,side,side)
        ctx.restore()
        for(let i=0; i<pos.count; i++) {
            const y = pos.getY(i)
            if(y < -1.4) continue
            ctx.fillStyle = y<-.3 ? '#39919b' : y<.75 ? '#e9af68' : y<6 ? '#8d9d3c' : y<12 ? '#748031' : '#566a35'
            ctx.beginPath()
            ctx.arc(pos.getX(i),pos.getZ(i),.86,0,Math.PI*2)
            ctx.fill()
        }
        for(const tree of trees) {
            ctx.beginPath()
            ctx.arc(tree.x+.42,tree.z+.55,1.85*tree.scale,0,Math.PI*2)
            ctx.fillStyle = '#35262959'
            ctx.fill()
            ctx.fillStyle = {oak:'#495c20',cherry:'#f48383',birch:'#d36b36'}[tree.species]
            ctx.beginPath()
            ctx.arc(tree.x,tree.z,1.6*tree.scale,0,Math.PI*2)
            ctx.fill()
        }
        if(night) {
            ctx.fillStyle = '#10163788'
            ctx.fillRect(-limit,-half,side,side)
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
        for(let x=96;x<=limit;x+=step) for(let z=-half;z<=half;z+=step) {
            const y=islandSurface(x,z)
            if(y< -1.4) continue
            disc(x,z,.86,y<-.3?'#39919b':y<.2?'#e9af68':winter?'#d8e7f1':'#98ae51')
        }
        for(const [x,z,h] of firs) if(!onRoad(x,z)) disc(x,z,h*.36,'#236952')
        for(const points of routes) path(points.map(([x,z])=>({x,z})),7,'#bc9380')
        disc(pond.x,pond.z,pond.r,'#5faac7')
        for(const [x,z] of cottages) {
            ctx.fillStyle='#9a4138'
            ctx.fillRect(x-5,z-4,10,8)
        }
        disc(plaza.x,plaza.z,15.8,'#b34e40')
        disc(plaza.x,plaza.z,12.8,'#e8b97c')
        disc(plaza.x,plaza.z,7,'#225b44')
        if(night) {
            ctx.fillStyle='#10163788'
            ctx.fillRect(96,-half,side,side)
        }
        disc(plaza.x,plaza.z,2,'#ffe376')
        const east=[{x:78,z:6},{x:124,z:6}]
        path(east,9,'#e69754')
        path(east,8,asphalt)
        ctx.setLineDash([2.5,3.5])
        path(east,.45,'#ffd076')
        path(road,.45,'#ffd076')
        path(link.slice(9,-9),.45,'#ffd076')
        cache.set(image.src,canvas)
        return canvas
    }
}
