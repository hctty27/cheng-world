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

export const teslaRoadster = {
    id: 'tesla-roadster-2020', name: 'garage.roadster', detail: 'garage.roadsterDetail',
    inlineCabin: null,
    electric: true, fixedPaint: true,
    mapIcon: 'ui/map/player-roadster.svg',
    garagePoster: 'vehicle/posters/roadster.webp',
    credit: {
        title: 'Tesla Roadster 2020',
        author: 'metarex.4d',
        source: 'https://sketchfab.com/3d-models/tesla-roadster-2020-1fbf29e297bd4a17ac39a00a378441d8',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        notes: 'ROADSTER-CREDITS.md'
    },
    fit: {
        ...su7Ultra.fit, z: .538, radius: .2225,
        trail: [ -1.52, -.57, .42 ],
        colliders: [
            [ 1.48, .18, .64, 0, -.56 ],
            [ .64, .105, .50, -.15, -.265 ],
            [ 1.58, .16, .60, 0, -.61 ]
        ]
    }
}

export const porsche911 = {
    id: 'porsche-911-carrera-4s', name: 'garage.porsche911', detail: 'garage.porsche911Detail',
    garageStudio: true,
    inlineCabin: null,
    electric: false, fixedPaint: true,
    mapIcon: 'ui/map/player-porsche-911.svg',
    garagePoster: 'vehicle/posters/porsche-911.webp',
    credit: {
        title: 'Porsche 911 Carrera 4S',
        author: 'Karol Miklas',
        source: 'https://sketchfab.com/3d-models/free-porsche-911-carrera-4s-d01b254483794de3819786d93e0e1ebf',
        license: 'CC BY-SA 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        notes: 'PORSCHE-911-CREDITS.md'
    },
    fit: {
        ...su7Ultra.fit, z: .612, radius: .269,
        colliders: [
            [ 1.61, .18, .76, 0, -.59 ],
            [ .65, .16, .61, -.20, -.18 ],
            [ 1.79, .16, .72, 0, -.61 ]
        ]
    }
}

export const visionGt = {
    id: 'xiaomi-vision-gt', name: 'garage.visionGt', detail: 'garage.visionGtDetail',
    inlineCabin: null,
    garageStudio: true,
    electric: true, fixedPaint: true,
    mapIcon: 'ui/map/player-vision-gt.svg',
    garagePoster: 'vehicle/posters/vision-gt.webp',
    credit: {
        title: 'Xiaomi Vision GT',
        author: 'hartwelkisaka',
        source: 'https://sketchfab.com/3d-models/xiaomi-vision-gt-a464599492e94e508b999b4775141727',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        notes: 'VISION-GT-CREDITS.md'
    },
    fit: {
        ...su7Ultra.fit, z: .682, radius: .273,
        trail: [ -1.65, -.62, .53 ],
        colliders: [
            [ 1.59, .18, .76, -.03, -.57 ],
            [ .60, .12, .58, .07, -.28 ],
            [ 1.73, .15, .73, -.01, -.62 ]
        ]
    }
}

export const vehicles = [su7Ultra, yu7, teslaRoadster, porsche911, visionGt]
