import { BufferGeometry, Matrix4, Vector3 } from 'three'

// Separate already-authored faces without modifying the cached GLTF
// geometry. The two resulting geometries share immutable attributes.
export function tagCabinTriangles(mesh, matrix, inside, name)
{
    const source = mesh.geometry
    const position = source.getAttribute('position')
    if(!position || source.groups.length > 1 || Array.isArray(mesh.material)) return 0
    const scratch = new Vector3()
    const test = index => inside(scratch.fromBufferAttribute(position,index).applyMatrix4(matrix))
    const loop = source.index
    const index = i => loop ? loop.getX(i) : i
    const marked = [], retained = []
    for(let i=0;i+2<(loop?.count ?? position.count);i+=3)
    {
        const a=index(i),b=index(i+1),c=index(i+2)
        ;(test(a) && test(b) && test(c) ? marked : retained).push(a,b,c)
    }
    if(!marked.length) return 0
    if(!retained.length)
    {
        mesh.name=name
        return marked.length / 3
    }
    const geometry = indices =>
    {
        const result = new BufferGeometry()
        for(const [key,attribute] of Object.entries(source.attributes)) result.setAttribute(key,attribute)
        result.setIndex(indices)
        return result
    }
    const part=mesh.clone(false)
    part.name=name
    part.geometry=geometry(marked)
    mesh.geometry=geometry(retained)
    mesh.parent.add(part)
    return marked.length / 3
}

export function markVisionCabin(chassis)
{
    chassis.updateWorldMatrix(true,true)
    const inverse=new Matrix4().copy(chassis.matrixWorld).invert()
    for(const mesh of chassis.getObjectsByProperty('isMesh',true))
    {
        const kind=mesh.material?.name?.toLowerCase()
        if(!['glass','blac','shine'].includes(kind)) continue
        const matrix=new Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)
        if(kind==='glass')
            tagCabinTriangles(mesh,matrix,p=>Math.abs(p.z)<.525&&p.y>-.570&&p.x>-.390,'modelDriverGlass')
        else
            tagCabinTriangles(mesh,matrix,p=>p.x>.127&&p.x<.273&&p.y>-.592&&p.y<-.430&&p.z>-.360&&p.z<-.047,
                'modelFactorySteeringWheel')
    }
}

// Keep a little of the original seat and yoke tones when the game uses
// saturated terrain bounce and nighttime colours. Do not alter body paint.
export function markCabinFinish(mesh)
{
    if(!mesh?.material || Array.isArray(mesh.material)) return
    const material=mesh.material.clone()
    material.name='modelCabinTint:' + material.name
    mesh.material=material
}
