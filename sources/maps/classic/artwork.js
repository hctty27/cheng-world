import { route, bridge } from './ridge.js'
import { classicManifest } from './manifest.ts'

// Both maps use the same north-up canvas. Cache the two lighting variants per world.
export function classicArtwork(land,trees) {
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
        ctx.fillRect(-208,-96,304,192)
        ctx.drawImage(image,-terrainSize/2,-terrainSize/2,terrainSize,terrainSize)
        const pos = land.attributes.position
        // Feather the water around the island into the original sea artwork.
        const water = ctx.createRadialGradient(-151,0,19,-151,0,70)
        water.addColorStop(0,night?'#14445b':'#4eafa9')
        water.addColorStop(.74,night?'#12334d':'#29606b')
        water.addColorStop(1,'transparent')
        ctx.save()
        ctx.scale(1,1.26)
        ctx.fillStyle = water
        ctx.fillRect(-221,-73,140,146)
        ctx.restore()
        for(let i=0; i<pos.count; i++) {
            const y = pos.getY(i)
            if(y < -1.4) continue
            ctx.fillStyle = y<-.3 ? '#39919b' : y<.75 ? '#e9af68' : y<6 ? '#8d9d3c' : y<12 ? '#748031' : '#566a35'
            ctx.beginPath()
            ctx.arc(pos.getX(i),pos.getZ(i),.89,0,Math.PI*2)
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
            ctx.fillRect(-208,-96,112,192)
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
        ctx.setLineDash([2.5,3.5])
        path(road,.45,'#ffd076')
        path(link.slice(9,-9),.45,'#ffd076')
        cache.set(image.src,canvas)
        return canvas
    }
}
