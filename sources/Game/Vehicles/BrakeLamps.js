import { color, positionLocal, texture, uniform } from 'three/tsl'

// The light atlases are shared with front / reverse lamps. Restrict brake glow
// to the authored rear lens region of each model and its matching atlas pixels.
const profiles = {
    'xiaomi-su7-ultra': {
        name: /^Xiaomi.*carLight_bulb(?:_2)?_carLight_bulb/i,
        region: p => p.x.smoothstep(1.9, 2.02).mul(p.y.smoothstep(.69, .75)),
        strength: 3.25,
    },
    'xiaomi-yu7-2025': {
        name: /^Yu7.*carLight_bulb_([23])_carLight_bulb_\1/i,
        region: p => p.x.smoothstep(1.92, 2.09).mul(p.y.smoothstep(.89, .93)),
        strength: 4.3,
    },
    'xiaomi-su7-pro-wing': {
        name: /SM_RearKit.*MAT_Lights_216/i,
        region: p => p.z.negate().smoothstep(2.01, 2.12).mul(p.y.smoothstep(.664, .679)),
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
    const materials = meshes.map(mesh =>
    {
        const source = mesh.material
        const paint = texture(source.map).rgb
        const red = paint.r.sub(paint.g.max(paint.b)).smoothstep(.025, .13)
            .mul(paint.r.smoothstep(.032, .16))
        const lens = profile.lens ? profile.lens(paint) : red
        const emission = color('#ff341c').mul(lens.mul(profile.region(positionLocal)).mul(braking).mul(profile.strength))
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

    return {
        update(active) { braking.value = active ? 1 : 0 },
        dispose() { for(const material of materials) material.dispose() }
    }
}
