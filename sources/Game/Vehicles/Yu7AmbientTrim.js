import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three/webgpu'
import { ultraAmbientStrength as ambientNightStrength } from './UltraAmbientTrim.js'

function mountStrip(chassis, surface, material, { name, sample, direction, faceDepth, reverse = false })
{
    if(!surface) return null
    const columns = 16
    const ray = new Raycaster()
    const rayDirection = direction.clone().transformDirection(chassis.matrixWorld)
    const point = new Vector3()
    const xyz = [], indices = []
    for(let column = 0; column <= columns; column++)
    {
        const t = column / columns
        const taper = column === 0 || column === columns ? .35 : 1
        for(const edge of [-1, 1])
        {
            ray.set(chassis.localToWorld(sample(point, t, edge * taper)), rayDirection)
            const hit = ray.intersectObject(surface, false)[0]
            if(!hit) return null
            chassis.worldToLocal(point.copy(hit.point))
            const depth = point.dot(direction)
            if(depth < faceDepth[0] || depth > faceDepth[1]) return null
            point.addScaledVector(direction, -.0016)
            xyz.push(point.x, point.y, point.z)
        }
        if(column)
        {
            const i = 2 * (column - 1)
            if(reverse) indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2)
            else indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
        }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
    geometry.setIndex(indices)
    const mesh = new Mesh(geometry, material)
    mesh.name = name
    mesh.visible = false
    chassis.add(mesh)
    return mesh
}

export class Yu7AmbientTrim
{
    constructor(chassis)
    {
        this.material = new MeshBasicMaterial({
            color: '#6ed4f0', transparent: true, opacity: 0,
            depthWrite: false, toneMapped: false
        })
        chassis.updateWorldMatrix(true, true)
        const meshes = chassis.getObjectsByProperty('isMesh', true)
        const dash = meshes.find(mesh => /carInternal_Dashboard.*INT_Dash/i.test(mesh.name))
        const doors = meshes.filter(mesh => /carInternal_DoorFront.*Int_DoorF/i.test(mesh.name))
        // Center-screen lower lip: native narrow fascia just below the map,
        // not part of the display face and not a replacement for its bezel.
        this.strips = [ mountStrip(chassis, dash, this.material, {
            name: 'yu7AmbientDashboard',
            sample: (p, t, y) => p.set(.24, -.3833 + y * .00065, -.094 + .188 * t),
            direction: new Vector3(1, 0, 0),
            faceDepth: [ .272, .290 ]
        }) ]
        const point = new Vector3()
        for(const side of [-1, 1])
        {
            const door = doors.find(mesh => {
                mesh.geometry.computeBoundingBox()
                const center = mesh.geometry.boundingBox?.getCenter(point)
                if(!center) return false
                mesh.localToWorld(center)
                return side * chassis.worldToLocal(center).z > .43
            })
            // Front section of each original door's upper trim, before the
            // inset handle pocket. Mount strips on their own curved door faces.
            this.strips.push(mountStrip(chassis, door, this.material, {
                name: side < 0 ? 'yu7AmbientDriverDoor' : 'yu7AmbientPassengerDoor',
                sample: (p, t, y) => p.set(.170 + .102 * t, -.376 + .007 * t + y * .0009, side * .36),
                direction: new Vector3(0, 0, side),
                faceDepth: [ .48, .56 ],
                reverse: side > 0
            }))
        }
        this.strips = this.strips.filter(Boolean)
    }

    update(progress)
    {
        const opacity = ambientNightStrength(progress) * .54
        this.material.opacity = opacity
        for(const mesh of this.strips) mesh.visible = opacity > .001
    }

    hide()
    {
        this.update(undefined)
    }

    dispose()
    {
        for(const mesh of this.strips)
        {
            mesh.removeFromParent()
            mesh.geometry.dispose()
        }
        this.material.dispose()
    }
}
