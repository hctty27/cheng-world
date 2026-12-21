import { Box3, Group, Vector3 } from 'three'
import { mountSu7ProSteering, mountSu7ProDriverGlass, su7ProCabinParts } from './su7ProCabinParts.js'
import { mountSu7ProBadges } from './su7ProBadges.js'

export function rigSu7Pro(source, fit, referenceRim)
{
    const raw = source.clone(true)
    const wheelNames = ['3DWheel_Front_L', '3DWheel_Front_R', '3DWheel_Rear_L', '3DWheel_Rear_R']
    const wheels = wheelNames.map(name => raw.getObjectByName(name))
    if(wheels.some(wheel => !wheel) || !raw.getObjectByName('SU7_Pro_Rear_Wing'))
        throw new Error('Incomplete SU7 Pro wheel or rear wing geometry')

    const scene = new Group()
    const chassis = new Group()
    chassis.name = 'chassis'
    const body = new Group()
    body.name = 'bodyPainted'
    const wheelContainer = new Group()
    wheelContainer.name = 'wheelContainer'
    const cylinder = new Group()
    cylinder.name = 'wheelCylinder'
    chassis.add(body)
    body.add(raw)
    wheelContainer.add(cylinder)
    scene.add(chassis, wheelContainer)
    raw.scale.multiplyScalar(200 / 3)
    raw.rotation.y += Math.PI / 2
    raw.updateWorldMatrix(true, true)

    const centers = wheels.map(wheel => new Box3().setFromObject(wheel).getCenter(new Vector3()))
    cylinder.attach(wheels[0])
    wheels[0].position.sub(centers[0])
    if(referenceRim)
    {
        const oldRim = wheels[0].getObjectsByProperty('isMesh', true)
            .find(mesh => /SM_Hub_L.*MAT_Tire_Hub_127/i.test(mesh.name))
        const required = ['su7AeroBarrel', 'su7AeroSilver', 'su7AeroGraphite', 'su7AeroPanel']
        if(oldRim && required.every(name => referenceRim.getObjectByName(name)?.isMesh))
        {
            oldRim.removeFromParent()
            // The recovered 19-inch rim is already centered on the game's
            // canonical left wheel. Keep the stock rubber, rotor and caliper.
            cylinder.add(referenceRim.clone(true))
        }
    }
    wheels.slice(1).forEach(wheel => wheel.removeFromParent())
    raw.position.add(new Vector3(
        -centers.reduce((sum, center) => sum + center.x, 0) / 4,
        fit.wheelY - centers.reduce((sum, center) => sum + center.y, 0) / 4,
        -centers.reduce((sum, center) => sum + center.z, 0) / 4
    ))
    mountSu7ProDriverGlass(chassis)
    mountSu7ProBadges(chassis)
    const steering = new Group()
    steering.name = su7ProCabinParts.wheel
    chassis.add(steering)
    mountSu7ProSteering(chassis, steering)
    return scene
}
