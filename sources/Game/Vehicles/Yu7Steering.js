import { Group, MathUtils, Vector3 } from 'three/webgpu'
import { yu7CabinParts } from './rigYu7.js'

// Fit to the rounded side grips on the compressed Top_4 rim. Top_2
// is the horn/buttons/spokes assembly, whose centroid sits lower than
// the mechanical axis and makes the whole rim orbit if used as the pivot.
export const yu7SteeringCenter = new Vector3(.18999, -.31906, -.26040)
export const yu7SteeringAxis = new Vector3(-Math.cos(.40962), Math.sin(.40962), 0)

export class Yu7Steering
{
    constructor(chassis)
    {
        this.chassis = chassis
        this.parts = chassis.getObjectsByProperty('name', yu7CabinParts.steeringWheel)
            .map(mesh => ({ mesh, parent: mesh.parent }))
        this.wheel = new Group()
        this.wheel.name = 'yu7SteeringPivot'
        this.wheel.position.copy(yu7SteeringCenter)
        this.angle = 0
        chassis.add(this.wheel)
        for(const { mesh } of this.parts) this.wheel.attach(mesh)
    }

    update(steering, dt)
    {
        const target = MathUtils.clamp((Number.isFinite(steering) ? steering : 0) * 4.4, -2.7, 2.7)
        this.angle = MathUtils.damp(this.angle, target, 13, MathUtils.clamp(dt, 0, .1))
        this.wheel.quaternion.setFromAxisAngle(yu7SteeringAxis, this.angle)
    }

    reset()
    {
        if(this.angle)
        {
            this.angle = 0
            this.wheel.quaternion.identity()
        }
    }

    dispose()
    {
        this.reset()
        for(const { mesh, parent } of this.parts) parent.attach(mesh)
        this.wheel.removeFromParent()
    }
}
