// The same north-up artwork and coordinate conversion as the full-screen map.
export class CockpitMap
{
    constructor(screen)
    {
        this.screen = screen
        this.nextDraw = 0
    }

    update(game, heading)
    {
        const { map, physicalVehicle, ticker, terrain } = game
        if(ticker.elapsed < this.nextDraw) return
        this.nextDraw = ticker.elapsed + 1 / 15

        const position = physicalVehicle.position ?? physicalVehicle.renderPose?.position
        if(!Number.isFinite(position?.x) || !Number.isFinite(position?.z)) return
        const image = map.artwork.get(map.textureUrl)
        const { x, z } = position
        if(this.image === image && this.language === game.i18n.language &&
            Math.hypot(x - this.x, z - this.z) < 0.07 && Math.abs(heading - this.heading) < 0.007)
            return

        const { ctx, texture } = this.screen
        const size = terrain.size * 10
        const center = map.worldToMap(position)
        const {width,height} = ctx.canvas ?? {width:640,height:384}
        const cx = width / 2, cy = height * 222 / 384
        ctx.fillStyle = '#122233'
        ctx.fillRect(0, 0, width, height)
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(heading)
        if(image) ctx.drawImage(image, -center.x * size, -center.y * size, size, size)
        ctx.restore()

        // Rotate the map, keeping text upright and the car pointing up.
        const sin = Math.sin(heading), cos = Math.cos(heading)
        ctx.textAlign = 'center'
        ctx.font = 'bold 30px sans-serif'
        ctx.lineJoin = 'round'
        for(const item of game.respawns.items.values())
        {
            const point = item?.position
            if(!Number.isFinite(point?.x) || !Number.isFinite(point?.z)) continue
            const dx = (point.x - x) * 10, dz = (point.z - z) * 10
            const px = cx + dx * cos - dz * sin, py = cy + dx * sin + dz * cos
            if(px < 16 || px > width - 16 || py < 16 || py > height - 16) continue
            const label = game.i18n.t(`map.${item.name}`)
            if(label.startsWith('map.')) continue
            ctx.fillStyle = '#102033'
            ctx.strokeStyle = 'white'
            ctx.lineWidth = 4
            ctx.beginPath()
            ctx.arc(px, py, 10, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
            if(py < 75 || (Math.abs(py - cy - 34) < 38 && Math.abs(px - cx) < 132)) continue
            const margin = Math.min(120, width * .19)
            const left = Math.min(width - margin, Math.max(margin, px))
            ctx.lineWidth = 9
            ctx.strokeStyle = '#0b192add'
            ctx.strokeText(label, left, py - 22, 210)
            ctx.fillStyle = 'white'
            ctx.fillText(label, left, py - 22, 210)
        }

        ctx.beginPath()
        ctx.arc(cx, cy, 47, 0, Math.PI * 2)
        ctx.fillStyle = '#0d273bbd'
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(cx, cy - 33)
        ctx.lineTo(cx + 25, cy + 25)
        ctx.lineTo(cx, cy + 15)
        ctx.lineTo(cx - 25, cy + 25)
        ctx.closePath()
        ctx.fillStyle = '#1bdef8'
        ctx.fill()
        ctx.lineWidth = 5
        ctx.strokeStyle = 'white'
        ctx.stroke()

        ctx.fillStyle = '#081522dc'
        ctx.beginPath()
        ctx.roundRect(width - 176, 18, 154, 58, 28)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.fillText((360 - Math.round(heading * 180 / Math.PI)) % 360 + '°', width - 78, 58)
        ctx.save()
        ctx.translate(width - 142, 47)
        ctx.rotate(heading)
        ctx.fillStyle = '#ff785b'
        ctx.beginPath()
        ctx.moveTo(0, -21)
        ctx.lineTo(10, 0)
        ctx.lineTo(-10, 0)
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(0, 21)
        ctx.lineTo(10, 0)
        ctx.lineTo(-10, 0)
        ctx.fillStyle = 'white'
        ctx.fill()
        ctx.restore()
        texture.needsUpdate = true
        this.image = image
        this.x = x
        this.z = z
        this.heading = heading
        this.language = game.i18n.language
    }
}
