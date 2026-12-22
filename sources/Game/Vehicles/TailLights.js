import { Vector3, Matrix4, Float32BufferAttribute } from 'three/webgpu'
import { attribute, color, mix, uniform, vec4 } from 'three/tsl'
import { isHeadlightNight } from './headlightMode.js'
import { tailLightProfiles } from './tailLightParts.js'

export const tailLightLevel = (progress, braking) => braking ? 1 : isHeadlightNight(progress) ? .22 : 0

// Match the intentional brake demand in PhysicsVehicle, including a pedal
// opposite to the direction of travel (mobile/reverse). Do not count the
// standing idle/parking brake or mere regeneration as brake light demand.
export const hasBrakeDemand = (player, physics) => Boolean(player.braking) ||
    (physics.speed > .5 && ((player.accelerating > 0 && !physics.goingForward) ||
        (player.accelerating < 0 && physics.goingForward)))

export class TailLights
{
    constructor(game)
    {
        this.game = game
        this.level = uniform(0)
        this.parts = []
    }

    unmount()
    {
        // Restore the outer tail-light layer before Headlights restores its
        // own underlying front-projector layer on the shared atlas meshes.
        for(const { mesh, originalGeometry, originalMaterial, geometry, material } of this.parts)
        {
            mesh.geometry = originalGeometry
            mesh.material = originalMaterial
            geometry.dispose()
            material.dispose()
        }
        this.parts.length = 0
        this.level.value = 0
    }

    mount(chassis, vehicle)
    {
        this.unmount()
        const profiles = tailLightProfiles[vehicle.inlineCabin?.profile] ?? []
        if(!profiles.length) return
        chassis.updateWorldMatrix(true,true)
        const worldToChassis = new Matrix4().copy(chassis.matrixWorld).invert()
        const meshes = chassis.getObjectsByProperty('isMesh',true)
        const selected = []
        const counts = { left:0, center:0, right:0 }
        for(const profile of profiles)
        {
            const mesh = meshes.find(m => profile.mesh.test(m.name))
            if(!mesh?.geometry.attributes.uv || !mesh.material.outputNode) return
            const originalGeometry = mesh.geometry
            const { position,uv } = originalGeometry.attributes
            const transform = new Matrix4().copy(worldToChassis).multiply(mesh.matrixWorld)
            const values = new Float32Array(position.count), point = new Vector3()
            for(let i=0;i<position.count;i++)
            {
                point.fromBufferAttribute(position,i).applyMatrix4(transform)
                if(profile.mask(point,uv.getX(i),uv.getY(i)))
                {
                    values[i] = 1
                    counts[point.z < -.28 ? 'left' : point.z > .28 ? 'right' : 'center']++
                }
            }
            if(!values.some(Boolean)) return
            selected.push({mesh,values,originalGeometry,originalMaterial:mesh.material})
        }
        // Refuse a partial calibration instead of lighting only one side.
        if(!counts.left || !counts.center || !counts.right) return
        for(const part of selected)
        {
            const {mesh,values,originalGeometry,originalMaterial} = part
            const geometry = originalGeometry.clone()
            geometry.setAttribute('nativeTailMask',new Float32BufferAttribute(values,1))
            const material = originalMaterial.clone()
            const original = originalMaterial.outputNode
            const power = attribute('nativeTailMask','float').mul(this.level)
            // Original material is rendered unchanged at zero. The mask is
            // the native strip's actual mesh, so no lamp glass or high lamp
            // is replaced and front-projector shaders remain independent.
            material.outputNode = vec4(mix(original.rgb,color('#ff0816').mul(2.0),power),original.a)
            mesh.geometry = geometry
            mesh.material = material
            this.parts.push({...part,geometry,material})
        }
        this.update()
    }

    update()
    {
        this.level.value = tailLightLevel(this.game.dayCycles.progress,hasBrakeDemand(this.game.player,this.game.physicalVehicle))
    }
}
