import { Vector3 } from 'three/webgpu'
import { UltraCockpit } from './UltraCockpit.js'
import { createSu7ProAmbientTrim } from './Su7ProAmbientTrim.js'
import { splitCabinMirrorGlass } from './UltraMirrors.js'
import { proInteriorTrim, su7ProCabinParts } from './su7ProCabinParts.js'

// Native display planes of the supplied Pro model, in chassis coordinates.
export const su7ProScreens = {
    map: { center: [ .370, -.3794, 0 ], width: .219, height: .140, tilt: -.262 },
    speed: { center: [ .4105, -.358, -.2766 ], width: .143, height: .032, tilt: -.296 },
}

export function splitSu7ProCabinMirrorGlass(chassis)
{
    return splitCabinMirrorGlass(chassis, proInteriorTrim, p =>
        Math.abs(p.x - .2027) < .0005 && p.y > -.160 && p.y < -.123 && Math.abs(p.z) < .0751)
}

export function splitSu7ProLeftMirrorGlass(chassis)
{
    // The rear-facing polished face is part of the exterior details atlas,
    // not the horizontal indicator strip in the neighboring glass primitive.
    return splitCabinMirrorGlass(chassis, /SM_Base.*_Base_012_.*Details_MAT/i, p =>
        p.x > .305 && p.x < .374 && p.y > -.333 && p.y < -.248 && p.z > -.739 && p.z < -.607,
        normal => normal.x < -.8 && normal.z > .35)
}

export class Su7ProCockpit extends UltraCockpit
{
    constructor(chassis)
    {
        super(chassis, chassis.getObjectByName(su7ProCabinParts.wheel), {
            name: 'su7Pro',
            steeringCenter: [ .265, -.389, -.2766 ],
            steeringAxis: new Vector3(-.927, .375, 0).normalize(),
            steeringPreSplit: true,
            screens: su7ProScreens,
            mirrors: {
                splitCabin: splitSu7ProCabinMirrorGlass,
                mirrorName: 'su7ProInteriorMirror',
                leftSurface: { split: splitSu7ProLeftMirrorGlass, name: 'su7ProLeftDoorMirror', offset: [.316, -.287, -.70] }
            },
            mountAmbientTrim: createSu7ProAmbientTrim,
        })
        this.pivot.name = 'su7ProSteeringPivot'
    }
}
