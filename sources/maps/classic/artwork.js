import { route } from './ridge.js'
import { classicManifest } from './manifest.ts'

// Both maps use the same north-up canvas. Cache the two lighting variants per world.
export function classicArtwork(land,trees,pier) {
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
        for(let i=0; i<pos.count; i++) {
            const y = pos.getY(i)
            if(y < -1.4) continue
            ctx.fillStyle = y<-.3 ? '#39919b' : y<.75 ? '#e9af68' : y<6 ? '#8d9d3c' : y<12 ? '#748031' : '#566a35'
            ctx.fillRect(pos.getX(i)-.6,pos.getZ(i)-.6,1.2,1.2)
        }
        for(const tree of trees) {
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
        path(pier,7.2,night ? '#815a4c' : '#cf8953')
        ctx.setLineDash([2.5,3.5])
        path(road,.45,'#ffd076')
        cache.set(image.src,canvas)
        return canvas
    }
}
