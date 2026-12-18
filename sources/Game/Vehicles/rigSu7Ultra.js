import { Box3, Group, Vector3 } from 'three'

// The site's Object3D.clone override copies names, not userData.
export const ultraCabinParts = {
    windshield: 'ultraDriverWindshield',
    driverWindow: 'ultraDriverWindow',
    steeringWheel: 'ultraFactorySteeringWheel'
}

// Convert the imported car into the same rigid chassis / animated wheel
// hierarchy as the garage's other models. The authoring axes are +Z forward.
export function rigSu7Ultra(source, fit)
{
    const raw = source.clone(true)
    const wheels = [ 1, 2, 3, 4 ].map(index => raw.getObjectByName(`Rim_${index}`))
    if(wheels.some(wheel => !wheel))
        throw new Error('Incomplete SU7 Ultra wheel geometry')

    const scene = new Group()
    const chassis = new Group()
    chassis.name = 'chassis'
    const body = new Group()
    body.name = 'bodyPainted'
    chassis.add(body)
    const wheelContainer = new Group()
    wheelContainer.name = 'wheelContainer'
    const cylinder = new Group()
    cylinder.name = 'wheelCylinder'
    wheelContainer.add(cylinder)
    scene.add(chassis, wheelContainer)
    body.add(raw)
    // This glass is tinted and exported one-sided. Keep exterior windows for
    // chase/garage, but remove this pane from first-person rendering only.
    raw.traverse(node =>
    {
        if(node.isMesh && /carGlass_front_1.*_Windows_0/i.test(node.name))
            node.name = ultraCabinParts.windshield
        // This transmissive pane covers every ray from the driver to the left lens.
        if(node.isMesh && /carGlass_front_2_Side_2.*_Windows_0/i.test(node.name))
            node.name = ultraCabinParts.driverWindow
        if(node.isMesh && /carInternal_SteeringWheel/i.test(node.name))
            node.name = ultraCabinParts.steeringWheel
    })
    raw.scale.multiplyScalar(200 / 3)
    raw.rotation.y += Math.PI / 2
    raw.updateWorldMatrix(true, true)

    // The canonical wheel is on the negative Z side after rotation; the
    // existing controller mirrors its mounting direction for positive Z.
    const centers = wheels.map(wheel => new Box3().setFromObject(wheel).getCenter(new Vector3()))
    cylinder.attach(wheels[0])
    wheels[0].position.sub(centers[0])
    wheels.slice(1).forEach(wheel => wheel.removeFromParent())
    raw.position.add(new Vector3(
        -centers.reduce((sum, p) => sum + p.x, 0) / 4,
        fit.wheelY - centers.reduce((sum, p) => sum + p.y, 0) / 4,
        0
    ))
    return scene
}
