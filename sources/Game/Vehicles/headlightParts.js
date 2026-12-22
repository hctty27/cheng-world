// Bounds in the rig's chassis space, taken from the shipped original models.
// Ultra and YU7 use an atlas shared with the rear lamps, so UV selection alone
// is not sufficient. Limit the emission to the native front projector faces.
export const headlightProfiles = {
    'su7-pro': {
        mesh: /SM_FrontKit.*_Base_032_.*MAT_Lights_216/i,
        origin: [1.585,-.542,.51],
    },
    ultra: {
        mesh: /carLight_bulb_carLight_bulb_.*Details/i,
        origin: [1.59,-.52,.51],
        weights: (p,u,v) => {
            if(p.x < 1.30 || p.x > 1.40 || Math.abs(p.z) < .48 || Math.abs(p.z) > .57 ||
                p.y < -.573 || p.y > -.478 || u < .133 || u > .301 || v < .271 || v > .391)
                return [0,0]
            return p.y > -.53 ? [1,0] : [0,1]
        }
    },
    yu7: {
        mesh: /carLight_bulb_3_carLight_bulb_3_.*CAR_L/i,
        origin: [1.58,-.49,.51],
        weights: (p,u,v) => {
            if(p.x < 1.34 || p.x > 1.49 || Math.abs(p.z) < .39 || Math.abs(p.z) > .582 ||
                p.y < -.532 || p.y > -.487 || u < .130 || u > .306 || v < .609 || v > .731)
                return [0,0]
            return Math.abs(p.z) > .43 ? [1,0] : [0,1]
        }
    }
}
