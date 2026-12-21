import { Group, Vector3 } from 'three'
import { markCabinFinish, markVisionCabin } from './markModelCabin.js'

// The optimized source is already +X-forward. Its wheel meshes are
// centered at the four measured hubs and retain their original sides.
const wheelbase = 3.0161
const radii = [ .39685, .39685, .42715, .42715 ]
export function rigVisionGt(source, fit)
{
    const raw = source.clone(true)
    const scene = new Group()
    const chassis = new Group()
    chassis.name = 'chassis'
    const body = new Group()
    body.name = 'bodyPainted'
    chassis.add(body)
    body.add(raw)
    const wheelContainer = new Group()
    wheelContainer.name = 'wheelContainer'
    scene.add(chassis, wheelContainer)
    raw.scale.multiplyScalar(2 / wheelbase)
    raw.updateWorldMatrix(true, true)

    const wheels = Array.from({ length: 4 }, (_, i) => raw.getObjectByName('VisionWheel' + i))
    if(wheels.some(wheel => !wheel))
        throw new Error('Incomplete Vision GT wheel geometry')
    const centers = wheels.map(wheel => wheel.getWorldPosition(new Vector3()))
    const average = centers.reduce((sum, center) => sum.add(center), new Vector3()).divideScalar(centers.length)
    for(let i = 0; i < wheels.length; i++)
    {
        const variant = new Group()
        variant.name = 'wheelVariant' + i
        const spinning = new Group()
        spinning.name = 'wheelCylinder'
        variant.add(spinning)
        wheelContainer.add(variant)
        spinning.attach(wheels[i])
        wheels[i].position.sub(centers[i])
        const radiusScale = fit.radius / (radii[i] * 2 / wheelbase)
        spinning.scale.set(radiusScale, radiusScale, 1)
    }
    raw.position.set(-average.x, fit.wheelY - average.y, -average.z)
    markVisionCabin(chassis)
    for(const wheel of chassis.getObjectsByProperty('name','modelFactorySteeringWheel')) markCabinFinish(wheel)
    return scene
}
