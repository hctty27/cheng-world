import { tourbillonCabin } from '../Game/Vehicles/tourbillonCabinParts.js'
import { tourbillonFit } from '../Game/Vehicles/rigTourbillon.js'

const modelCredit = (title, model, notes) => ({
    title,
    author: 'Ddiaz Design',
    source: `https://sketchfab.com/3d-models/${model}`,
    license: 'CC BY-NC-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    notes
})

export const su7Ultra = {
    id: 'xiaomi-su7-ultra', name: 'garage.su7Ultra', detail: 'garage.ultraDetail',
    electric: true, fixedPaint: true, separateReverseLights: true,
    mapIcon: 'ui/map/player-su7-ultra.svg',
    credit: modelCredit('2025 Xiaomi SU7 Ultra', '2025-xiaomi-su7-ultra-5fd4113db0a846a4884f575de60b298e', 'SU7-ULTRA-CREDITS.md'),
    // Eye in camera-local coordinates: left-hand seat, behind the actual steering wheel.
    inlineCabin: { profile: 'ultra', eye: [ -0.26, -0.19, 0.08 ], pitch: -0.10 },
    fit: {
        x: 1, z: 0.553, radius: 0.237, wheelY: -0.74, restLength: 1.07,
        closeFenders: true,
        trail: [ -1.62, -0.5, 0.45 ],
        colliders: [
            [ 1.49, 0.24, 0.65, 0, -0.55 ],
            [ 0.68, 0.16, 0.52, -0.12, -0.17 ],
            [ 1.71, 0.2, 0.64, 0, -0.6 ]
        ]
    }
}
export const yu7 = {
    id: 'xiaomi-yu7-2025', name: 'garage.yu7', detail: 'garage.yu7Detail',
    electric: true, fixedPaint: true, separateReverseLights: true,
    mapIcon: 'ui/map/player-yu7.svg',
    credit: modelCredit('2025 Xiaomi YU7', '2025-xiaomi-yu7-3b8daf98bbe54e1389e6bb107575105f', 'YU7-CREDITS.md'),
    inlineCabin: { profile: 'yu7', eye: [ -0.26, -0.16, 0.10 ], pitch: -0.10 },
    fit: {
        ...su7Ultra.fit, x: 1, z: 0.565, radius: 0.256,
        trail: [ -1.55, -0.47, 0.48 ],
        colliders: [
            [ 1.50, 0.29, 0.66, 0, -0.49 ],
            [ 0.85, 0.2, 0.58, -0.12, -0.13 ],
            [ 1.67, 0.18, 0.65, 0, -0.58 ]
        ]
    }
}
export const tourbillon = {
    id: 'bugatti-tourbillon', name: 'garage.tourbillon', detail: 'garage.tourbillonDetail',
    electric: false, fixedPaint: true, separateReverseLights: true,
    mapIcon: 'ui/map/player-tourbillon.svg',
    inlineCabin: tourbillonCabin,
    credit: modelCredit('2026 Bugatti Tourbillon', '2026-bugatti-tourbillon-4f63f5a74611477989cefd9861b9784a', 'TOURBILLON-CREDITS.md'),
    fit: tourbillonFit
}

// Only the dedicated review deployment and local opt-ins expose new models.
const preview = !import.meta.env?.SSR && import.meta.env?.VITE_VEHICLES_REVIEW === '1'
const yu7Enabled = preview || (import.meta.env?.DEV && !import.meta.env.SSR && import.meta.env.VITE_LOCAL_YU7 === '1')
const tourbillonEnabled = preview || (import.meta.env?.DEV && !import.meta.env.SSR && import.meta.env.VITE_LOCAL_TOURBILLON === '1')
export const vehicles = [su7Ultra, ...(yu7Enabled ? [yu7] : []), ...(tourbillonEnabled ? [tourbillon] : [])]
