import { color, positionLocal, texture, uniform } from 'three/tsl'
import { addHighBrakeLamp } from './HighBrakeLamp.js'

// The light atlases are shared with front / reverse lamps. Restrict brake glow
// and night tail glow to the authored lamp band. The high stop lamp is handled separately.
const profiles = {
    'xiaomi-su7-ultra': {
        name: /^Xiaomi.*carLight_bulb(?:_2)?_carLight_bulb/i,
        region: p => p.x.smoothstep(1.9, 2.02).mul(p.y.smoothstep(.69, .75)).mul(p.y.smoothstep(.90, .93).oneMinus()),
        sides: p => p.z.abs().smoothstep(.39, .52),
        tailStrength: .56,
        strength: 3.25,
    },
    'xiaomi-yu7-2025': {
        name: /^Yu7.*carLight_bulb_([23])_carLight_bulb_\1/i,
        region: p => p.x.smoothstep(1.92, 2.09).mul(p.y.smoothstep(.89, .93)).mul(p.y.smoothstep(1.10, 1.14).oneMinus()),
        sides: p => p.z.abs().smoothstep(.37, .49),
        tailStrength: .77,
        strength: 4.3,
    },
    'xiaomi-su7-pro-wing': {
        name: /SM_RearKit.*MAT_Lights_216/i,
        region: p => p.z.negate().smoothstep(2.00, 2.12).mul(p.y.smoothstep(.637, .650)).mul(p.y.smoothstep(.752, .779).oneMinus()),
        sides: p => p.x.abs().smoothstep(.40, .53).mul(p.y.smoothstep(.661, .677)),
        tailStrength: .55,
        // This asset bakes the upper tail light LEDs as neutral gray, not red.
        lens: paint => paint.r.min(paint.g).min(paint.b).smoothstep(.12, .40),
        strength: 3.25,
    }
}

export function findVehicleBrakeLamps(chassis, vehicleId)
{
    const profile = profiles[vehicleId]
    return profile ? chassis.getObjectsByProperty('isMesh', true)
        .filter(mesh => profile.name.test(mesh.name) && mesh.material.map) : []
}

export function bindVehicleBrakeLamps(chassis, vehicleId, createMaterial)
{
    const profile = profiles[vehicleId]
    const meshes = findVehicleBrakeLamps(chassis, vehicleId)
    if(!meshes.length) return null

    // One uniform per equipped vehicle; never mutate the shared vehicle material
    // cache or the garage's pristine template.
    const braking = uniform(0)
    const tail = uniform(0)
    const materials = meshes.map(mesh =>
    {
        const source = mesh.material
        const paint = texture(source.map).rgb
        const red = paint.r.sub(paint.g.max(paint.b)).smoothstep(.025, .13)
            .mul(paint.r.smoothstep(.032, .16))
        const lens = profile.lens ? profile.lens(paint) : red
        const sideBrightness = profile.sides(positionLocal).mul(braking).mul(profile.strength)
        const emission = color('#ff341c').mul(lens.mul(profile.region(positionLocal)).mul(tail.add(sideBrightness)))
        const material = createMaterial({
            colorNode: source._colorNode ?? paint,
            alphaNode: source._alphaNode,
            side: source.side,
            shadowSide: source.shadowSide,
            depthWrite: source.depthWrite,
            transparent: source.transparent,
            emissionNode: emission,
        })
        mesh.material = material
        return material
    })

    const highBrakeLamp = addHighBrakeLamp(chassis, vehicleId, createMaterial)
    return {
        update(active, night) {
            braking.value = active ? 1 : 0
            if(highBrakeLamp) highBrakeLamp.visible = Boolean(active)
            tail.value = night ? profile.tailStrength : 0
        },
        dispose() {
            for(const material of materials) material.dispose()
            if(highBrakeLamp) {
                highBrakeLamp.removeFromParent()
                highBrakeLamp.material.dispose()
                highBrakeLamp.geometry.dispose()
            }
        }
    }
}
