import { Group, MathUtils, Vector3 } from 'three/webgpu'
import { tourbillonCabinParts } from './tourbillonCabinParts.js'

// Radius plane measured from the outer wheel, not the central instrument pod.
const pivot = new Vector3(.40494,-.45859,-.26691)
const axis = new Vector3(-.92494,.38012,.00246).normalize()

export class TourbillonSteering
{
    constructor(chassis)
    {
        this.chassis = chassis
        this.parts = chassis.getObjectsByProperty('name',tourbillonCabinParts.steeringWheel)
            .map(mesh=>({mesh,parent:mesh.parent}))
        this.wheel = new Group()
        this.wheel.name = 'tourbillonSteeringPivot'
        this.wheel.position.copy(pivot)
        this.angle = 0
        chassis.add(this.wheel)
        for(const {mesh} of this.parts) this.wheel.attach(mesh)
    }

    update(steer,dt)
    {
        const target = MathUtils.clamp((Number.isFinite(steer) ? steer : 0)*4.4,-2.7,2.7)
        this.angle = MathUtils.damp(this.angle,target,13,MathUtils.clamp(dt,0,.1))
        this.wheel.quaternion.setFromAxisAngle(axis,this.angle)
    }

    reset()
    {
        this.angle = 0
        this.wheel.quaternion.identity()
    }

    dispose()
    {
        this.reset()
        for(const {mesh,parent} of this.parts) parent.attach(mesh)
        this.wheel.removeFromParent()
    }
}
