export const su7Ultra = {
    id: 'xiaomi-su7-ultra', name: 'garage.su7Ultra', detail: 'garage.ultraDetail',
    electric: true, fixedPaint: true, separateReverseLights: true,
    mapIcon: 'ui/map/player-su7-ultra.svg',
    // Eye in camera-local coordinates: left-hand seat, behind the actual steering wheel.
    inlineCabin: { eye: [ -0.26, -0.19, 0.08 ], pitch: -0.10 },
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
// The third-party model is available in local opt-in and the dedicated review build.
export const ultraEnabled = !import.meta.env?.SSR && (
    import.meta.env?.VITE_SU7_ULTRA_REVIEW === '1' ||
    (import.meta.env?.DEV && import.meta.env.VITE_LOCAL_SU7_ULTRA === '1')
)
export const vehicles = [ su7Ultra ]
