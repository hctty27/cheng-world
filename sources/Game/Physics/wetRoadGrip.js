import { clamp, smoothstep } from '../utilities/maths.js'

// Constants use simulated seconds and the same speed units as PhysicsVehicle.
const wettingTime = 7
const dryingTime = 32
const minimumWetSpeed = 2.5
const fullWetSpeed = 7

export function updateRoadWetness(previous, weather, dt)
{
    // Rain drives the effects in the existing weather system, including snow.
    // Only the liquid fraction builds road wetness; light drizzle is negligible.
    const rain = weather?.rain?.value ?? 0
    const snow = clamp(weather?.snow?.value ?? 0, 0, 1)
    const liquid = rain * (1 - snow) ** 4
    const target = smoothstep(liquid, .04, .36)
    const tau = target > previous ? wettingTime : dryingTime
    const next = previous + (target - previous) * -Math.expm1(-dt / tau)
    return target === 0 && next < 1e-4 ? 0 : next
}

export function wetRoadSpeedWeight(wetness, speed)
{
    return wetness * smoothstep(speed, minimumWetSpeed, fullWetSpeed)
}
