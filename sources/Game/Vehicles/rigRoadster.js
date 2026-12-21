import { Box3, Group, Matrix4, Vector3 } from 'three'
import { markCabinFinish, tagCabinTriangles } from './markModelCabin.js'

// Sketchfab's original is +Z forward. Use the same two-unit wheelbase
// as the other cars while retaining each authored side and its own rims.
const originalWheelbase = 2.9216
const originalWheelRadius = [ .325, .325, .3442, .3442 ]
const wheelNames = [ 'Ft.R', 'Ft.L', 'Bk.R', 'Bk.L' ]
const normalized = name => name.replace(/[^a-zA-Z0-9]/g, '')
const treadNames = [ '002', '001', '004', '003' ]

export function rigRoadster(source, fit)
{
    const raw = source.clone(true)
    const scene = new Group()
    const chassis = new Group()
    chassis.name = 'chassis'
    const body = new Group()
    body.name = 'bodyPainted'
    chassis.add(body)
    body.add(raw)
    raw.traverse(node =>
    {
        if(!node.isMesh) return
        const name = normalized(node.name)
        if(/^roadster(?:008interior|009seats|010seats)/i.test(name)) markCabinFinish(node)
        if(name.startsWith('roadster011mirror')) node.name = 'modelFactoryMirrorGlass'
        if(/^roadster(?:007|059)Glassmidtint/i.test(name)) node.name = 'modelDriverGlass'
    })
    const wheelContainer = new Group()
    wheelContainer.name = 'wheelContainer'
    scene.add(chassis, wheelContainer)
    raw.scale.multiplyScalar(2 / originalWheelbase)
    raw.rotation.y += Math.PI / 2
    raw.updateWorldMatrix(true, true)

    const wheels = wheelNames.map(name =>
        raw.getObjectsByProperty('isObject3D', true).find(node => normalized(node.name) === 'TRDEFWheel' + normalized(name)))
    const treads = wheels.map((wheel, index) =>
        wheel?.children.find(node => normalized(node.name) === 'roadster' + treadNames[index]))
    if(treads.some(tread => !tread))
        throw new Error('Incomplete Roadster wheel geometry')

    const centers = treads.map(tread => new Box3().setFromObject(tread, true).getCenter(new Vector3()))
    if(centers.some((center, index) => (index < 2) !== (center.x > 0) || (index % 2 === 0) !== (center.z > 0)))
        throw new Error('Invalid Roadster wheel orientation')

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
        // Rapier runs a common rolling radius on all four corners. Scale
        // the diameter only, preserving each tire's original width.
        spinning.scale.set(fit.radius / (originalWheelRadius[i] * 2 / originalWheelbase),
            fit.radius / (originalWheelRadius[i] * 2 / originalWheelbase), 1)
    }

    raw.position.x -= centers.reduce((sum, center) => sum + center.x, 0) / centers.length
    raw.position.y += fit.wheelY - centers.slice(0, 2).reduce((sum, center) => sum + center.y, 0) / 2
    chassis.updateWorldMatrix(true,true)
    const steering = raw.getObjectsByProperty('isMesh', true).find(mesh => /^roadster014Metal/i.test(normalized(mesh.name)))
    if(steering)
    {
        const toChassis = new Matrix4().copy(chassis.matrixWorld).invert().multiply(steering.matrixWorld)
        tagCabinTriangles(steering,toChassis,p=>p.x<.300,'modelFactorySteeringWheel')
    }
    for(const wheel of chassis.getObjectsByProperty('name','modelFactorySteeringWheel')) markCabinFinish(wheel)
    return scene
}
