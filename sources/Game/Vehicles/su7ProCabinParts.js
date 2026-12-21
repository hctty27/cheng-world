import { Matrix4, Vector3 } from 'three'

export const su7ProCabinParts = {
    windshield: 'su7ProDriverWindshield',
    driverWindow: 'su7ProDriverWindow',
    wheel: 'su7ProFactorySteeringWheel',
}

export const proInteriorTrim = /SM_Interior.*_Base_054_.*Details_MAT/i
export const proInteriorDetails = /SM_Interior.*_Base_055_.*Details_INT/i

// The cockpit is packed into material primitives, rather than individual
// objects. Seed the factory sub-parts by vertex in this pinned GLB, then trace
// whole connected pieces through triangulation and across texture seams.
const wheelParts = [
    [proInteriorTrim, [50, 53, 63, 252, 4780, 4817]],
    [proInteriorDetails, [46, 54, 74, 86, 106, 241, 265, 468]]
]

function splitSu7ProMesh(chassis, mesh, seeds, within)
{
    const geometry = mesh.geometry, index = geometry.index
    const position = geometry.getAttribute('position')
    if(!position || !index || Math.max(...seeds) >= position.count) return null
    const parents = Uint32Array.from({ length: position.count }, (_, i) => i)
    const lookup = new Map()
    const transform = new Matrix4().copy(chassis.matrixWorld).invert().multiply(mesh.matrixWorld)
    const point = new Vector3()
    const find = i => {
        while(parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i] }
        return i
    }
    const join = (a,b) => { parents[find(a)] = find(b) }
    const bounds = []
    for(let i=0; i<position.count; i++)
    {
        point.fromBufferAttribute(position,i).applyMatrix4(transform)
        const key = point.toArray().map(value => Math.round(value * 1e5)).join(',')
        if(lookup.has(key)) join(i, lookup.get(key))
        else lookup.set(key, i)
        bounds.push(point.clone())
    }
    for(let i=0; i<index.count; i+=3)
    {
        join(index.getX(i),index.getX(i+1))
        join(index.getX(i),index.getX(i+2))
    }
    const roots = new Set(seeds.map(find))
    const fixed = [], moving = []
    for(let i=0; i<index.count; i+=3)
    {
        const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
        const target = roots.has(find(a)) ? moving : fixed
        // Never detach the dashboard or seats if the source topology changes.
        if(target === moving && [a,b,c].some(j => !within(bounds[j]))) return null
        target.push(a,b,c)
    }
    if(!moving.length || !fixed.length) return null
    return { moving: geometry.clone().setIndex(moving), fixed: geometry.clone().setIndex(fixed) }
}

export function mountSu7ProSteering(chassis, wheel)
{
    chassis.updateWorldMatrix(true, true)
    const meshes = chassis.getObjectsByProperty('isMesh', true)
    const splits = []
    for(const [pattern, seeds] of wheelParts)
    {
        const mesh = meshes.find(mesh => pattern.test(mesh.name))
        const split = mesh && splitSu7ProMesh(chassis, mesh, seeds, ({x,y,z}) =>
            x>=.20 && x<=.33 && y>=-.50 && y<=-.26 && z>=-.41 && z<=-.145)
        if(split) splits.push({ mesh, ...split })
    }
    if(splits.length !== wheelParts.length)
    {
        for(const { moving, fixed } of splits) { moving.dispose(); fixed.dispose() }
        return
    }
    for(const { mesh, moving, fixed } of splits)
    {
        const piece = mesh.clone(false)
        piece.name = su7ProCabinParts.wheel + 'Piece'
        piece.geometry = moving
        mesh.parent.add(piece)
        wheel.attach(piece)
        mesh.geometry = fixed
    }
}


export function mountSu7ProDriverGlass(chassis)
{
    chassis.updateWorldMatrix(true, true)
    const meshes = chassis.getObjectsByProperty('isMesh', true)
    const panes = [
        [ /SM_RearKit.*_Base_060_.*MAT_Glass_231/i, 312, su7ProCabinParts.windshield, ({x,y,z}) =>
            x>=.12 && x<=.78 && y>=-.39 && y<=-.07 && Math.abs(z)<=.54 ],
        [ /SM_Base.*_Base_010_.*MAT_Glass_231/i, 74, su7ProCabinParts.driverWindow, ({x,y,z}) =>
            x>=-.23 && x<=.44 && y>=-.34 && y<=-.07 && z>=-.55 && z<=-.43 ],
    ]
    for(const [pattern, seed, name, within] of panes)
    {
        const glass = meshes.find(mesh => pattern.test(mesh.name))
        const split = glass && splitSu7ProMesh(chassis, glass, [seed], within)
        if(!split) continue
        const pane = glass.clone(false)
        pane.name = name
        pane.geometry = split.moving
        glass.parent.add(pane)
        glass.geometry = split.fixed
    }
}
