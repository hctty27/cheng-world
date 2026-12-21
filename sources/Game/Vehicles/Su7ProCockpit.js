import { Vector3 } from 'three/webgpu'
import { UltraCockpit } from './UltraCockpit.js'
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
            mirrors: { splitCabin: splitSu7ProCabinMirrorGlass, mirrorName: 'su7ProInteriorMirror', includeLeft: false },
            ambient: false,
        })
        this.pivot.name = 'su7ProSteeringPivot'
    }
}
