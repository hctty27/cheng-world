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
    garagePoster: 'vehicle/posters/su7-ultra.webp',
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
    garagePoster: 'vehicle/posters/yu7.webp',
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

export const su7Pro = {
    id: 'xiaomi-su7-pro-wing', name: 'garage.su7Pro', detail: 'garage.su7ProDetail',
    electric: true, fixedPaint: true,
    inlineCabin: { profile: 'su7-pro', eye: [ -.264, -.151, .082 ], pitch: -.12, fov: 72 },
    mapIcon: 'ui/map/player-su7-pro.svg',
    garagePoster: 'vehicle/posters/su7-pro.webp',
    credit: modelCredit('2024 Xiaomi SU7 Max (base model)', '2024-xiaomi-su7-max-db30dd1e254243b4ba002c6ce65df052', 'SU7-PRO-CREDITS.md'),
    fit: {
        x: 1, z: 0.568, radius: 0.253, wheelY: -0.74, restLength: 1.07,
        closeFenders: true,
        trail: [ -1.62, -0.5, 0.47 ],
        colliders: [
            [ 1.46, 0.24, 0.64, 0, -0.55 ],
            [ 0.68, 0.16, 0.52, -0.12, -0.17 ],
            [ 1.65, 0.2, 0.64, 0, -0.6 ]
        ]
    }
}

export const defaultVehicle = su7Pro
export const vehicles = [defaultVehicle, su7Ultra, yu7]
