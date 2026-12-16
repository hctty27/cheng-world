// Holding reverse while still moving forward applies the brakes first.
// Keep the camera on during a backwards coast, without triggering it on a collision.
export function reverseEngaged(previous, throttle, speed)
{
    if(throttle < 0) return speed <= (previous ? 1 : 0.5)
    return previous && speed < -0.2
}

const pitch = 0.39
const height = 0.88

// Bicycle-model guide projected onto level ground. X is positive on the car's right.
// The rear image is mirrored, so a right turn curves to the right on the display.
export function guidePoint(distance, side, curvature, halfWidth, focalLength)
{
    const angle = curvature * distance
    const x = Math.abs(curvature) < 0.0001 ? 0 : (1 - Math.cos(angle)) / curvature
    const z = Math.abs(curvature) < 0.0001 ? distance : Math.sin(angle) / curvature
    const lateral = x + side * halfWidth * Math.cos(angle)
    const depth = z - side * halfWidth * Math.sin(angle)
    const scale = focalLength / (depth * Math.cos(pitch) + height * Math.sin(pitch))
    return [ lateral * scale, (height * Math.cos(pitch) - depth * Math.sin(pitch)) * scale ]
}

export class ReverseView
{
    constructor(game)
    {
        this.game = game
        this.canvas = game.domElement.querySelector('.js-rear-guides')
        this.ctx = this.canvas.getContext('2d')
    }

    show(visible)
    {
        this.game.canvasElement.classList.toggle('is-reversing', visible)
        this.canvas.hidden = !visible
    }

    update(camera, heading, steering)
    {
        const { vehicles, physicalVehicle, viewport } = this.game
        const { fit } = vehicles.current
        // Mount slightly inside the bumper, close to the height of the tailgate.
        camera.position.y += height - (fit.radius - fit.wheelY)
        camera.rotation.set(-pitch, heading + Math.PI, 0, 'YXZ')

        const { canvas, ctx } = this
        const width = viewport.width, screenHeight = viewport.height
        const ratio = Math.min(viewport.pixelRatio, 2)
        const kmh = Math.round(physicalVehicle.xzSpeed * 3.6)
        const angle = Math.round(steering * 100) / 100
        if(this.width === width && this.height === screenHeight && this.ratio === ratio &&
            this.angle === angle && this.kmh === kmh && this.fit === fit) return
        if(this.width !== width || this.height !== screenHeight || this.ratio !== ratio)
        {
            canvas.width = Math.round(width * ratio)
            canvas.height = Math.round(screenHeight * ratio)
            this.width = width
            this.height = screenHeight
            this.ratio = ratio
        }
        this.kmh = kmh
        this.angle = angle
        this.fit = fit
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        ctx.clearRect(0, 0, width, screenHeight)
        ctx.save()
        ctx.translate(width / 2, screenHeight / 2)
        ctx.lineWidth = Math.max(3, screenHeight / 145)
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        const curvature = -Math.tan(angle) / (2 * fit.x)
        const focal = screenHeight / (2 * Math.tan(camera.fov * Math.PI / 360))
        const point = (distance, side) => guidePoint(distance, side, curvature, fit.colliders[0][2], focal)
        for(const [ from, to, color ] of [[0.55, 1.15, '#ff5e68'], [1.15, 2.1, '#ffdb54'], [2.1, 3.8, '#55faba']])
        {
            ctx.strokeStyle = color
            ctx.beginPath()
            for(const side of [ -1, 1 ])
            {
                ctx.moveTo(...point(from, side))
                for(let i = 1; i <= 16; i++)
                    ctx.lineTo(...point(from + (to - from) * i / 16, side))
                ctx.lineTo(...point(to, side * 0.65))
            }
            ctx.stroke()
        }
        ctx.restore()

        ctx.fillStyle = '#0b152ae6'
        ctx.beginPath()
        ctx.roundRect(width / 2 - 75, 18, 150, 42, 21)
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.fillStyle = '#77fbe4'
        ctx.font = 'bold 22px sans-serif'
        ctx.fillText('R', width / 2 - 49, 47)
        ctx.fillStyle = 'white'
        ctx.font = 'bold 18px sans-serif'
        ctx.fillText(kmh + ' km/h', width / 2 + 16, 46)
    }
}
