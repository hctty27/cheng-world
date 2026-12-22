// Selection is in the original rig's chassis space, not the camera or a
// newly-drawn light strip. UV cutoffs separate the emitter rows from the
// shared housings, reflectors, reverse lamps and high-level brake lamps.
export const tailLightProfiles = {
    'su7-pro': [{
        mesh: /SM_RearKit.*_Base_059_.*MAT_Lights_216/i,
        mask: (p,u,v) => p.x >= -1.65 && p.x <= -1.49 && p.y >= -.446 && p.y <= -.395 &&
            Math.abs(p.z) <= .515 && u >= .072 && u <= .281 && v >= .124 && v <= .145
    }],
    ultra: [{
        mesh: /carLight_bulb_2_carLight_bulb_2_.*Details/i,
        mask: (p,u,v) => p.x >= -1.655 && p.x <= -1.575 && p.y >= -.444 && p.y <= -.422 &&
            Math.abs(p.z) <= .39 && u >= .935 && u <= .990 && v >= .010 && v <= .293
    },{
        mesh: /carLight_bulb_carLight_bulb_.*Details/i,
        mask: (p,u,v) => p.x >= -1.598 && p.x <= -1.468 && p.y >= -.441 && p.y <= -.383 &&
            Math.abs(p.z) >= .394 && Math.abs(p.z) <= .537 &&
            ((u >= .734 && u <= .938 && v >= .010 && v <= .152) ||
             (u >= .957 && u <= .985 && v >= .010 && v <= .098))
    }],
    yu7: [{
        mesh: /carLight_bulb_2_carLight_bulb_2_.*CAR_L/i,
        mask: (p,u,v) => p.x >= -1.665 && p.x <= -1.498 && p.y >= -.375 && p.y <= -.267 &&
            Math.abs(p.z) <= .432 && u >= .731 && u <= 1.002 && v >= .901 && v <= .984
    },{
        mesh: /carLight_bulb_3_carLight_bulb_3_.*CAR_L/i,
        mask: (p,u,v) => p.x >= -1.545 && p.x <= -1.429 && p.y >= -.376 && p.y <= -.290 &&
            Math.abs(p.z) >= .435 && Math.abs(p.z) <= .540 &&
            u >= .739 && u <= 1.001 && v >= .901 && v <= .983
    }]
}
