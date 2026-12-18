import { Box3, Group, Vector3 } from 'three'

// The asset's bonnet is +Z, rubber tread diameter is 0.00725 and the two
// axles sit 0.02838 units apart. Target the same 2-world-unit wheelbase as Ultra.
export const yu7SourceScale = 2 / 0.02838
const tirePart = /carTyre_02/i
const rotatingPart = /car(?:Tyre_02|Wheel(?:Logo(?:Font|Base)|AirVent|Hub|Rim)_ACAL09)/i

function namedAncestor(node, pattern, root)
{
    for(let ancestor = node; ancestor && ancestor !== root; ancestor = ancestor.parent)
        if(pattern.test(ancestor.name)) return ancestor
    return null
}

export function rigYu7(source, fit)
{
    const raw = source.clone(true)
    const scene = new Group()
    const chassis = new Group()
    chassis.name = 'chassis'
    const body = new Group()
    body.name = 'bodyPainted'
    chassis.add(body)
    const wheelContainer = new Group()
    wheelContainer.name = 'wheelContainer'
    const wheelCylinder = new Group()
    wheelCylinder.name = 'wheelCylinder'
    wheelContainer.add(wheelCylinder)
    scene.add(chassis, wheelContainer)
    body.add(raw)
    raw.scale.multiplyScalar(yu7SourceScale)
    raw.rotation.y += Math.PI / 2
    raw.updateWorldMatrix(true, true)

    const meshes = raw.getObjectsByProperty('isMesh', true)
    const tires = meshes.filter(mesh => namedAncestor(mesh, tirePart, raw))
        .map(mesh => ({ mesh, center: new Box3().setFromObject(mesh).getCenter(new Vector3()) }))
    if(tires.length !== 4) throw new Error('Incomplete YU7 tire geometry')

    // Keep the mounted calipers/body. Rebuild the four spinning assemblies
    // from the matching source tread, rim, hub and logo at the left-front tire.
    const frontLeft = tires.find(({ center }) => center.x > 0 && center.z < 0)
    if(!frontLeft) throw new Error('Invalid YU7 wheel orientation')
    const moving = meshes.flatMap(mesh => {
            const part = namedAncestor(mesh, rotatingPart, raw)
            if(!part) return []
            const center = new Box3().setFromObject(mesh).getCenter(new Vector3())
            const nearest = tires.reduce((best, item) =>
                item.center.distanceToSquared(center) < best.center.distanceToSquared(center) ? item : best)
            return [{ mesh, nearest, sourceName: part.name }]
        })
    for(const { mesh, nearest, sourceName } of moving)
    {
        if(nearest !== frontLeft)
        {
            mesh.removeFromParent()
            continue
        }
        mesh.name = sourceName
        wheelCylinder.attach(mesh)
        mesh.position.sub(frontLeft.center)
    }
    if(!wheelCylinder.children.includes(frontLeft.mesh) || wheelCylinder.children.length < 3)
        throw new Error('Incomplete YU7 wheel assembly')

    raw.position.x -= tires.reduce((sum, { center }) => sum + center.x, 0) / 4
    raw.position.y += fit.wheelY - tires.reduce((sum, { center }) => sum + center.y, 0) / 4
    return scene
}
