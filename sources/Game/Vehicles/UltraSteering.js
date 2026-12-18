import { Matrix4, Vector3 } from 'three/webgpu'

// Fit to the two original curved grips, not the sculpted horn cover.
// The normal points toward the driver, so positive steering turns left.
export const ultraSteeringCenter = [ .23874, -.36293, -.25666 ]
export const ultraSteeringAxis = new Vector3(-Math.cos(.3653), Math.sin(.3653), 0)

export function splitUltraSteeringGeometry(chassis, wheel)
{
    const original = wheel?.geometry
    const position = original?.getAttribute('position')
    const index = original?.index
    if(!position || !index) return null

    // The source uses one steering-wheel primitive for the rotating rim,
    // spokes and buttons AND the fixed wiper/indicator stalks and column.
    // Connect each native piece across UV seams before classifying it.
    chassis.updateWorldMatrix(true, true)
    const toChassis = new Matrix4().copy(chassis.matrixWorld).invert().multiply(wheel.matrixWorld)
    const component = new Uint32Array(position.count)
    const depth = new Float64Array(position.count)
    const vertices = new Map()
    const point = new Vector3()
    function find(i)
    {
        while(component[i] !== i)
        {
            component[i] = component[component[i]]
            i = component[i]
        }
        return i
    }
    function join(a, b)
    {
        component[find(a)] = find(b)
    }
    for(let i = 0; i < position.count; i++)
    {
        component[i] = i
        const key = point.fromBufferAttribute(position, i).toArray().join(',')
        if(vertices.has(key)) join(i, vertices.get(key))
        else vertices.set(key, i)
        point.applyMatrix4(toChassis)
        depth[i] = .914 * point.x - .406 * point.y
    }
    for(let i = 0; i < index.count; i += 3)
    {
        const a = index.getX(i)
        join(a, index.getX(i + 1))
        join(a, index.getX(i + 2))
    }
    const firstDepth = new Float64Array(position.count).fill(Infinity)
    for(let i = 0; i < position.count; i++)
    {
        const root = find(i)
        firstDepth[root] = Math.min(firstDepth[root], depth[i])
    }
    const moving = [], stationary = []
    for(let i = 0; i < index.count; i += 3)
    {
        const a = index.getX(i)
        // The forward-most moving piece begins below .3992 in this
        // projection, while fixed stalks/housings begin at .4046 or farther.
        const partition = firstDepth[find(a)] < .402 ? moving : stationary
        partition.push(a, index.getX(i + 1), index.getX(i + 2))
    }
    if(!moving.length || !stationary.length) return null
    return { moving: original.clone().setIndex(moving), stationary: original.clone().setIndex(stationary) }
}
