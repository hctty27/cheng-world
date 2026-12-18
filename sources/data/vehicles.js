// Half wheelbase, half track and tire radius in world units.
// Cuboids match PhysicsVehicle's main body, cabin and bumper, in that order.
const original = {
    x: 0.9, z: 0.75, radius: 0.4, wheelY: -0.59, restLength: 0.88,
    trail: [ -1.28, 0.1, 0.55 ],
    colliders: [
        [ 1.3, 0.4, 0.85, 0, -0.1 ],
        [ 0.5, 0.15, 0.65, 0, 0.4 ],
        [ 1.5, 0.5, 0.9, 0.1, -0.2 ]
    ]
}

export const su7 = {
    id: 'xiaomi-su7-pro-2024', name: 'garage.su7', detail: 'garage.jadeGrey',
    mapIcon: 'ui/map/player-su7.webp',
    electric: true, fixedPaint: true, separateReverseLights: true,
    fit: {
        x: 1, z: 0.563, radius: 0.24, wheelY: -0.74, restLength: 1.07,
        closeFenders: true,
        trail: [ -1.62, -0.5, 0.45 ],
        colliders: [
            [ 1.46, 0.24, 0.63, 0, -0.55 ],
            [ 0.68, 0.16, 0.51, -0.12, -0.17 ],
            [ 1.65, 0.2, 0.625, 0, -0.6 ]
        ]
    }
}
export const classic = { id: 'default', name: 'garage.classic', detail: 'garage.rewards', mapIcon: 'ui/map/player.webp', fit: original }
export const retro = { id: 'oldSchool', mapIcon: 'ui/map/player-retro.webp', fit: original }
export const su7Ultra = {
    ...su7, id: 'xiaomi-su7-ultra', name: 'garage.su7Ultra', detail: 'garage.ultraDetail',
    mapIcon: 'ui/map/player-su7-ultra.svg',
    // Eye in camera-local coordinates: left-hand seat, behind the actual steering wheel.
    inlineCabin: { eye: [ -0.26, -0.19, 0.08 ], pitch: -0.10 },
    fit: {
        ...su7.fit, z: 0.553, radius: 0.237,
        colliders: [
            [ 1.49, 0.24, 0.65, 0, -0.55 ],
            [ 0.68, 0.16, 0.52, -0.12, -0.17 ],
            [ 1.71, 0.2, 0.64, 0, -0.6 ]
        ]
    }
}
// The third-party model is available in local opt-in and the dedicated review build.
const ultraEnabled = !import.meta.env?.SSR && (
    import.meta.env?.VITE_SU7_ULTRA_REVIEW === '1' ||
    (import.meta.env?.DEV && import.meta.env.VITE_LOCAL_SU7_ULTRA === '1')
)
export const vehicles = ultraEnabled ? [ su7, su7Ultra, classic ] : [ su7, classic ]
