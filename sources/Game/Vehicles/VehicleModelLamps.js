import { Matrix4 } from 'three'
import { color, mix, positionLocal, texture, uniform, vec4 } from 'three/tsl'

// These selectors are the existing lens/LED meshes in the supplied GLBs.
// Their texture atlases also contain non-light pixels; do not light the housing,
// low bumper reflectors, turn/reverse LEDs or the high-mounted brake light.
const profiles = {
    'xiaomi-su7-ultra': {
        front: /^XiaomicarLight_bulb_carLight_bulb_/,
        rear: /^XiaomicarLight_bulb(?:_2)?_carLight_bulb_/,
        rearFloor: -.47, rearCeiling: -.35,
        rearLevels: { running: 1.12, braking: 3.7 },
        darkenRearLed: true
    },
    'xiaomi-su7-pro-wing': {
        front: /SM_FrontKit.*MAT_Lights_216/,
        rear: /SM_RearKit.*MAT_Lights_216/,
        rearFloor: -.48, rearCeiling: -.35
    },
    'xiaomi-yu7-2025': {
        front: /^Yu7carLight_bulb_1_carLight_bulb_1_/,
        rear: /^Yu7carLight_bulb_([23])_carLight_bulb_\1_/,
        rearFloor: -.40, rearCeiling: -.24,
        redAtlas: true
    }
}

export function vehicleLightLevels(night, braking, vehicleId)
{
    const levels = profiles[vehicleId]?.rearLevels ?? { running: .58, braking: 1.35 }
    return { front: night ? 1.35 : 0, rear: braking ? levels.braking : night ? levels.running : 0 }
}

export function bindVehicleModelLamps(chassis, vehicleId, createMaterial)
{
    const profile = profiles[vehicleId]
    if(!profile) return null
    const front = uniform(0)
    const rear = uniform(0)
    const bindings = []

    chassis.updateWorldMatrix(true, true)
    const worldToChassis = new Matrix4().copy(chassis.matrixWorld).invert()
    chassis.traverse(mesh =>
    {
        if(!mesh.isMesh || !mesh.material.map) return
        const isFront = profile.front.test(mesh.name)
        const isRear = profile.rear.test(mesh.name)
        if(!isFront && !isRear) return

        const source = mesh.material
        const paint = texture(source.map).rgb
        const toChassis = worldToChassis.clone().multiply(mesh.matrixWorld)
        const p = uniform(toChassis, 'mat4').mul(vec4(positionLocal, 1)).xyz
        const neutral = paint.r.min(paint.g).min(paint.b).smoothstep(.12, .42)
        const red = paint.r.sub(paint.g.max(paint.b)).smoothstep(.025, .13)
            .mul(paint.r.smoothstep(.032, .16))
        const maskFront = p.x.smoothstep(1.17, 1.24).mul(p.y.smoothstep(-.63, -.61))
        const maskRear = p.x.negate().smoothstep(1.26, 1.34)
            .mul(p.y.smoothstep(profile.rearFloor, profile.rearFloor + .015))
            .mul(p.y.smoothstep(profile.rearCeiling - .012, profile.rearCeiling).oneMinus())
        let emission = color('#f0f6ff').mul(neutral.mul(maskFront).mul(isFront ? front : 0))
        const rearLed = (profile.redAtlas ? red : neutral).mul(maskRear)
        let base = source._colorNode ?? paint
        if(isRear)
        {
            emission = emission.add(color('#ff2619').mul(rearLed.mul(rear)))
            // Ultra's pale LEDs are baked into its base-color atlas. Darken only
            // the mapped diode area, preserving the original lens, housing and front bulbs.
            if(profile.darkenRearLed)
                base = mix(base, color('#241014'), rearLed)
        }

        const material = createMaterial({
            colorNode: base,
            alphaNode: source._alphaNode,
            alphaTest: source.alphaTest,
            side: source.side,
            shadowSide: source.shadowSide,
            depthWrite: source.depthWrite,
            depthTest: source.depthTest,
            transparent: source.transparent,
            emissionNode: emission,
        })
        mesh.material = material
        bindings.push({ mesh, material, source })
    })
    if(!bindings.length) return null

    return {
        update(braking, night) {
            const levels = vehicleLightLevels(night, braking, vehicleId)
            front.value = levels.front
            rear.value = levels.rear
        },
        dispose() {
            for(const { mesh, material, source } of bindings) {
                if(mesh.material === material) mesh.material = source
                material.dispose()
            }
            bindings.length = 0
        }
    }
}
