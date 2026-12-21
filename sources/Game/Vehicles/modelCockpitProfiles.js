// Mounts in chassis coordinates: +X ahead, +Y up, -Z on the driver's side.
// These affect only the driver's view, not the exterior or handling.
export const modelCockpitProfiles = {
    roadster: {
        style: 'flat', wheel: [.242,-.511,-.239], wheelAxis: [-.98,.2,0],
        shell: 0x151b20, trim: 0x676f7b, accent: 0xe4eef4, displayTint: '#a3dcea',
        speed: {center:[.350,-.462,-.239], width:.133, height:.033, tilt:-.18},
        map: {center:[.253,-.550,0], width:.108, height:.099, tilt:-.843},
        mirror: {center:[.054,-.2397,.0002], width:.159, height:.036, tilt:0, factory:true}
    },
    vision: {
        style: 'yoke', wheel: [.198,-.509,-.204], wheelAxis: [-.976,.217,0], wheelScale:1,
        shell: 0x182626, trim: 0x466865, accent: 0x59d7bf, displayTint: '#69e5cd',
        speed: {center:[.156,-.504,-.204], width:.068, height:.044, tilt:-.195, onWheel:true},
        map: {center:[.252,-.564,.018], width:.129, height:.074, tilt:-.32},
        mirror: {center:[.208,-.323,-.055], width:.119, height:.035, tilt:0, digital:true}
    }
}
