import { Group, Vector3 } from 'three'

// The optimized asset splits both authored axle meshes into four wheel
// nodes and straightens the front wheels from their display pose.
const wheelbase = 2.440996
export function rigPorsche911(source, fit)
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
    raw.rotation.y += Math.PI / 2
    raw.updateWorldMatrix(true, true)

    const wheels = Array.from({ length: 4 }, (_, i) => raw.getObjectByName('PorscheWheel' + i))
    if(wheels.some(wheel => !wheel))
        throw new Error('Incomplete Porsche wheel geometry')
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
    }
    raw.position.set(-average.x, fit.wheelY - average.y, -average.z)
    return scene
}
