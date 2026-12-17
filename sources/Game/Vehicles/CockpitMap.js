// The same north-up artwork and coordinate conversion as the full-screen map.
export class CockpitMap
{
    constructor(screen)
    {
        this.screen = screen
        this.image = new Image()
        this.image.onload = () => this.dirty = true
        this.image.onerror = () => this.dirty = true
        this.dirty = true
        this.nextDraw = 0
    }

    update(game, heading)
    {
        const { map, physicalVehicle, ticker } = game
        if(this.url !== map.textureUrl)
        {
            this.url = map.textureUrl
            this.image.src = this.url
            this.dirty = true
        }
        if(ticker.elapsed < this.nextDraw) return
        this.nextDraw = ticker.elapsed + 1 / 15

        const { x, z } = physicalVehicle.position
        if(!this.dirty && this.language === game.i18n.language &&
            Math.hypot(x - this.x, z - this.z) < 0.07 && Math.abs(heading - this.heading) < 0.007)
            return
        this.x = x
        this.z = z
        this.heading = heading
        this.language = game.i18n.language
        this.dirty = false

        const { ctx, texture } = this.screen
        const width = map.manifest.bounds.width * 10
        const depth = map.manifest.bounds.depth * 10
        const center = map.worldToMap(physicalVehicle.position)
        const cx = 320, cy = 222
        ctx.fillStyle = '#122233'
        ctx.fillRect(0, 0, 640, 384)
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(heading)
        if(this.image.complete && this.image.naturalWidth)
            ctx.drawImage(map.artwork?.(this.image) ?? this.image, -center.x * width, -center.y * depth, width, depth)
        else
        {
            ctx.strokeStyle = '#284457'
            for(let n = -480; n <= 480; n += 48)
                ctx.strokeRect(n, n, 480 - n, 480 - n)
        }
        ctx.restore()

        // Rotate the map, keeping text upright and the car pointing up.
        const sin = Math.sin(heading), cos = Math.cos(heading)
        ctx.textAlign = 'center'
        ctx.font = 'bold 30px sans-serif'
        ctx.lineJoin = 'round'
        for(const item of game.respawns.items.values())
        {
            const dx = (item.position.x - x) * 10, dz = (item.position.z - z) * 10
            const px = cx + dx * cos - dz * sin, py = cy + dx * sin + dz * cos
            if(px < 16 || px > 624 || py < 16 || py > 368) continue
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
            const left = Math.min(520, Math.max(120, px))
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
        ctx.roundRect(464, 18, 154, 58, 28)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.fillText((360 - Math.round(heading * 180 / Math.PI)) % 360 + '°', 562, 58)
        ctx.save()
        ctx.translate(498, 47)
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
        ctx.strokeStyle = '#0c1119'
        ctx.lineWidth = 18
        ctx.strokeRect(0, 0, 640, 384)
        texture.needsUpdate = true
    }
}
