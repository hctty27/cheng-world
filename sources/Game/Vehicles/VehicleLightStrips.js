import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh } from 'three'
import { color, uniform } from 'three/tsl'

// Chassis-space profiles sampled against the actual car models. The narrow
// front bar bridges the original lamps without changing their mesh or paint.
const profiles = {
    'xiaomi-su7-ultra': {
        front: [.51, -.498, .030, [1.547, 1.546, 1.543, 1.538, 1.531, 1.521, 1.509, 1.494, 1.481, 1.467, 1.448, 1.421, 1.384]],
        rear: [.54, -.415, .015, [-1.642, -1.641, -1.639, -1.635, -1.630, -1.623, -1.616, -1.606, -1.594, -1.577, -1.553, -1.518, -1.442]]
    },
    'xiaomi-su7-pro-wing': {
        front: [.52, -.514, .026, [1.527, 1.526, 1.524, 1.520, 1.514, 1.507, 1.499, 1.485, 1.473, 1.459, 1.439, 1.415, 1.378]],
        rear: [.54, -.425, .015, [-1.634, -1.633, -1.627, -1.625, -1.621, -1.615, -1.612, -1.601, -1.587, -1.568, -1.545, -1.515, -1.449]]
    },
    'xiaomi-yu7-2025': {
        front: [.53, -.430, .015, [1.547, 1.546, 1.544, 1.540, 1.535, 1.529, 1.520, 1.512, 1.502, 1.488, 1.463, 1.428, 1.344]],
        rear: [.54, -.324, .015, [-1.635, -1.635, -1.632, -1.629, -1.622, -1.612, -1.598, -1.577, -1.554, -1.528, -1.501, -1.487, -1.435]]
    }
}

export function vehicleLightLevels(night, braking)
{
    return { front: night ? 1.35 : 0, rear: braking ? 1.35 : night ? .58 : 0 }
}

function makeStrip(data, side)
{
    const [halfWidth, baseY, outerRise, samples] = data
    const count = samples.length - 1
    const pos = [], indices = []
    for(let i = -count; i <= count; i++)
    {
        const span = i / count, z = span * halfWidth
        const y = baseY + outerRise * span * span
        const x = samples[Math.abs(i)] + side * .011
        const halfThickness = (side === 1 ? .0065 : .0085) * (1 - .35 * Math.abs(span) ** 8)
        pos.push(x, y - halfThickness, z, x, y + halfThickness, z)
        if(i < count)
        {
            const k = 2 * (i + count)
            indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
        }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
}

export function bindVehicleLightStrips(chassis, vehicleId, createMaterial)
{
    const profile = profiles[vehicleId]
    if(!profile) return null
    const createStrip = (data, direction, name, tint) =>
    {
        const intensity = uniform(0)
        const mesh = new Mesh(makeStrip(data, direction), createMaterial({
            colorNode: color('#000000'),
            emissionNode: color(tint).mul(intensity),
            side: DoubleSide,
            hasCoreShadows: false,
            hasDropShadows: false,
            hasLightBounce: false,
        }))
        mesh.name = name
        mesh.visible = false
        chassis.add(mesh)
        return { mesh, intensity }
    }
    const front = createStrip(profile.front, 1, 'frontLightStrip', '#f0f6ff')
    const rear = createStrip(profile.rear, -1, 'rearLightStrip', '#ff2619')
    return {
        update(braking, night) {
            const levels = vehicleLightLevels(night, braking)
            front.intensity.value = levels.front
            rear.intensity.value = levels.rear
            front.mesh.visible = levels.front > 0
            rear.mesh.visible = levels.rear > 0
        },
        dispose() {
            for(const { mesh } of [ front, rear ]) {
                mesh.removeFromParent()
                mesh.material.dispose()
                mesh.geometry.dispose()
            }
        }
    }
}
