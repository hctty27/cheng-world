import { Group, MathUtils, Vector3 } from 'three/webgpu'
import { yu7CabinParts } from './rigYu7.js'

// Chassis-local center and normal of the authored YU7 rim; not the column.
const pivot = new Vector3(.200, -.348, -.2604)
const axis = new Vector3(-.906, .424, 0).normalize()

export class Yu7Steering
{
    constructor(chassis)
    {
        this.chassis = chassis
        this.parts = chassis.getObjectsByProperty('name', yu7CabinParts.steeringWheel)
            .map(mesh => ({ mesh, parent: mesh.parent }))
        this.wheel = new Group()
        this.wheel.name = 'yu7SteeringPivot'
        this.wheel.position.copy(pivot)
        this.angle = 0
        chassis.add(this.wheel)
        for(const { mesh } of this.parts) this.wheel.attach(mesh)
    }

    update(steering, dt)
    {
        const target = MathUtils.clamp((Number.isFinite(steering) ? steering : 0) * 4.4, -2.7, 2.7)
        this.angle = MathUtils.damp(this.angle, target, 13, MathUtils.clamp(dt, 0, .1))
        this.wheel.quaternion.setFromAxisAngle(axis, this.angle)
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
