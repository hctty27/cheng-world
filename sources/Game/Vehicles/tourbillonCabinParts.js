import { Box3, Matrix4, Mesh, Vector3 } from 'three'

// GLTF joins the two windscreen laminations and the wheel rim into larger
// primitives; isolate their authored, welded islands without altering assets.
export const tourbillonCabinParts = {
    windshield: 'tourbillonDriverWindshield',
    steeringWheel: 'tourbillonFactorySteeringWheel'
}
export const tourbillonCabin = { profile: 'tourbillon', eye: [-.267,-.355,-.15], pitch: -.09 }

function extract(mesh, chassis, select, name)
{
    const geometry = mesh.geometry
    const index = geometry.index
    if(!index) return
    mesh.updateWorldMatrix(true,false)
    const transform = new Matrix4().copy(chassis.matrixWorld).invert().multiply(mesh.matrixWorld)
    const pos = geometry.getAttribute('position')
    const groups = new Int32Array(pos.count).map((_,i) => i)
    const points = [], seen = new Map()
    function find(i)
    {
        while(groups[i] !== i) { groups[i] = groups[groups[i]]; i = groups[i] }
        return i
    }
    function join(a,b) { const i=find(a),j=find(b); if(i !== j) groups[i]=j }
    for(let i=0; i<pos.count; i++)
    {
        const p = new Vector3().fromBufferAttribute(pos,i).applyMatrix4(transform)
        points.push(p)
        const k = p.toArray().map(x=>Math.round(x*1e5)).join(':')
        if(seen.has(k)) join(i,seen.get(k))
        else seen.set(k,i)
    }
    for(let i=0; i<index.count; i+=3)
    {
        join(index.getX(i), index.getX(i+1))
        join(index.getX(i), index.getX(i+2))
    }
    const bounds = new Map()
    const size = new Vector3()
    for(let i=0; i<index.count; i++)
    {
        const n = index.getX(i), k = find(n)
        if(!bounds.has(k)) bounds.set(k, new Box3())
        bounds.get(k).expandByPoint(points[n])
    }
    const matches = [...bounds].filter(([,b])=>select(b,b.getSize(size)))
    if(matches.length !== 1) return
    const selected = matches[0][0]
    const moving = [], remainder = []
    for(let i=0; i<index.count; i+=3)
    {
        const a = index.getX(i)
        const shape = find(a) === selected ? moving : remainder
        shape.push(a,index.getX(i+1),index.getX(i+2))
    }
    // The split meshes retain source positions, normals, UVs and material.
    // Immutable vertex buffers can be shared; only the index buffers differ.
    const template = geometry.clone()
    template.setIndex(remainder)
    const part = geometry.clone()
    part.setIndex(moving)
    mesh.geometry = template
    const child = new Mesh(part,mesh.material)
    child.name = name
    mesh.add(child)
}

export function extractTourbillonCabin(chassis)
{
    chassis.updateWorldMatrix(true,true)
    const meshes = chassis.getObjectsByProperty('isMesh',true)
    for(const mesh of meshes)
    {
        const material = mesh.material?.name ?? ''
        if(/2026Window_Material1/i.test(material))
            extract(mesh,chassis,(b,s)=>b.min.x>.39 && b.max.x<1.01 && b.min.y>-.43 && b.max.y<-.20 && s.z>.95,
                tourbillonCabinParts.windshield)
        else if(/2026InteriorA_Material1/i.test(material))
            // Rotating rim spans the full width; the fixed gauge cluster in
            // the center is narrower and must remain on the steering column.
            extract(mesh,chassis,(b,s)=>b.min.x>.30 && b.max.x<.51 && b.min.y>-.59 && b.max.y<-.32 &&
                b.min.z>-.415 && b.max.z<-.12 && s.y>.22 && s.z>.255,
                tourbillonCabinParts.steeringWheel)
    }
}
