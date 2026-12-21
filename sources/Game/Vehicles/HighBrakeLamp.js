import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { color } from 'three/tsl'

// The source GLBs do not expose a separate high stop lamp. Fit the emitter
// to the top of the actual rear glass (the spoiler lip on YU7).
const rearWindows = {
    'xiaomi-su7-ultra': { name: /^Xiaomi.*carGlass_back_1_carGlass_back_1.*Windows/i, width: .26 },
    'xiaomi-yu7-2025': { name: /^Yu7.*carGlass_back_1_carGlass_back_1.*Windows/i, width: .34 },
    'xiaomi-su7-pro-wing': { name: /SM_RearKit.*MAT_Glass_231/i, width: .27 }
}

export function fitHighBrakeLamp(chassis, id)
{
    const profile = rearWindows[id]
    if(!profile) return null
    const glass = chassis.getObjectsByProperty('isMesh', true).find(mesh => profile.name.test(mesh.name))
    if(!glass) return null

    // Intersect in chassis space, with an independent two-sided test mesh.
    // This doesn't alter the car's glazing, including when viewed from inside.
    chassis.updateWorldMatrix(true, true)
    glass.updateWorldMatrix(true, false)
    const matrix = new Matrix4().copy(chassis.matrixWorld).invert().multiply(glass.matrixWorld)
    const bounds = new Box3().setFromBufferAttribute(glass.geometry.getAttribute('position')).applyMatrix4(matrix)
    const rayMaterial = new MeshBasicMaterial({ side: DoubleSide })
    const surface = new Mesh(glass.geometry, rayMaterial)
    surface.matrixWorld.copy(matrix)
    const ray = new Raycaster()
    const rear = bounds.min.x - .2
    const halfWidth = Math.min(profile.width / 2, (bounds.max.z - bounds.min.z) * .20)
    const mid = (bounds.min.z + bounds.max.z) * .5
    const offsets = [-1, -.75, -.50, -.25, 0, .25, .50, .75, 1]
    const height = .019
    try
    {
        for(const inset of [.07, .10, .14, .18, .23])
        {
            const y = bounds.max.y - (bounds.max.y - bounds.min.y) * inset
            const vertices = []
            for(const offset of offsets)
            {
                for(const dy of [-height / 2, height / 2])
                {
                    ray.set(new Vector3(rear, y + dy, mid + offset * halfWidth), new Vector3(1, 0, 0))
                    const hit = ray.intersectObject(surface, false)[0]
                    if(hit) vertices.push(hit.point.x - .003, hit.point.y, hit.point.z)
                }
            }
            // The full strip must meet the window so it can't float over a gap.
            if(vertices.length !== offsets.length * 6) continue
            const indices = []
            for(let i = 0; i < offsets.length - 1; i++)
            {
                const j = i * 2
                indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3)
            }
            const geometry = new BufferGeometry()
            geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
            geometry.setIndex(indices)
            geometry.computeVertexNormals()
            return geometry
        }
        return null
    }
    finally { rayMaterial.dispose() }
}

export function addHighBrakeLamp(chassis, id, createMaterial)
{
    const geometry = fitHighBrakeLamp(chassis, id)
    if(!geometry) return null
    const lens = color('#ff2815')
    const material = createMaterial({
        colorNode: lens,
        emissionNode: lens.mul(2.4),
        unlitMix: 1,
        hasCoreShadows: false,
        hasDropShadows: false,
        hasLightBounce: false,
    })
    const lamp = new Mesh(geometry, material)
    lamp.name = 'highBrakeLamp'
    lamp.visible = false
    chassis.add(lamp)
    return lamp
}
