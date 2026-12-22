import { Vector3, Matrix4, Float32BufferAttribute } from 'three/webgpu'
import { attribute, color, float, mix, uv, vec4 } from 'three/tsl'
import { HeadlightMode, nextHeadlightMode } from './headlightMode.js'
import { headlightProfiles } from './headlightParts.js'

// SU7 Pro's original front-light mesh uses a shared atlas. Only the
// small native projector regions are allowed to emit, never the housing,
// rear lights, glass or the body. Leave the original shader at mode zero.
export const proHeadlightMesh = headlightProfiles['su7-pro'].mesh
export const proProjectorRegions = [[.58,.697,.799,.891],[.81,.955,.653,.768]]


export class Headlights
{
    constructor(game)
    {
        this.game = game
        this.state = new HeadlightMode(game.dayCycles.progress)
        this.beam = game.lighting.headlights
        game.inputs.addActions([{ name: 'headlights', categories: ['wandering','racing'], keys: ['Keyboard.KeyK'] }])
        game.inputs.events.on('headlights', action => { if(action.trigger === 'start') this.cycle() })
    }

    mount(chassis, vehicle)
    {
        if(this.mesh)
        {
            this.mesh.material = this.original
            this.material.dispose()
            if(this.geometry)
            {
                this.mesh.geometry = this.originalGeometry
                this.geometry.dispose()
                this.geometry = null
            }
        }
        this.mesh = null
        this.chassis = chassis
        this.beam.mode.value = 0
        const profile = headlightProfiles[vehicle.inlineCabin?.profile]
        if(profile)
        {
            const mesh = chassis.getObjectsByProperty('isMesh',true).find(mesh => profile.mesh.test(mesh.name))
            if(mesh)
            {
                let masks
                if(profile.weights)
                {
                    chassis.updateWorldMatrix(true,true)
                    const transform = new Matrix4().copy(chassis.matrixWorld).invert().multiply(mesh.matrixWorld)
                    const {position,uv: coordinates} = mesh.geometry.attributes
                    if(!coordinates) { this.label(); return }
                    const weights = [], point = new Vector3(), totals = [0,0]
                    for(let i=0;i<position.count;i++)
                    {
                        point.fromBufferAttribute(position,i).applyMatrix4(transform)
                        const [low,high] = profile.weights(point,coordinates.getX(i),coordinates.getY(i))
                        weights.push(low,high)
                        totals[point.z < 0 ? 0 : 1] += low+high
                    }
                    // Avoid an uncalibrated projector on a changed model.
                    if(!totals[0] || !totals[1]) { this.label(); return }
                    this.originalGeometry = mesh.geometry
                    this.geometry = mesh.geometry.clone()
                    this.geometry.setAttribute('nativeProjectorMask',new Float32BufferAttribute(weights,2))
                    mesh.geometry = this.geometry
                    const mask = attribute('nativeProjectorMask','vec2')
                    masks = [mask.x,mask.y]
                }
                else
                {
                    masks = proProjectorRegions.map(([u0,u1,v0,v1]) =>
                        uv().x.greaterThanEqual(u0).and(uv().x.lessThanEqual(u1))
                        .and(uv().y.greaterThanEqual(v0)).and(uv().y.lessThanEqual(v1)).select(float(1),float(0)))
                }
                this.mesh = mesh
                const [x,y,z] = profile.origin
                this.origins = [new Vector3(x,y,-z),new Vector3(x,y,z)]
                this.original = mesh.material
                // Never modify the cached original/shared rear-lamp atlas.
                this.material = this.original.clone()
                const originalOutput = this.original.outputNode
                const power = masks[0].max(masks[1].mul(this.beam.mode.greaterThan(1.5).select(float(1),float(.36))))
                    .mul(this.beam.mode.greaterThan(.5).select(float(1),float(0)))
                const lit = mix(originalOutput.rgb, color('#fff5e6').mul(2.4), power)
                this.material.outputNode = vec4(lit,originalOutput.a)
                mesh.material = this.material
            }
        }
        this.label()
    }
    label()
    {
        const ui = this.game.options?.ui
        if(ui)
        {
            ui.headlightsAvailable = Boolean(this.mesh)
            ui.headlightsMode = this.state.mode
        }
    }
    set(mode)
    {
        if(!this.mesh || ![0,1,2].includes(mode)) return
        this.state.update(this.game.dayCycles.progress)
        this.state.mode = mode
        this.label()
        this.update()
    }
    cycle()
    {
        if(!this.mesh) return
        this.state.update(this.game.dayCycles.progress)
        this.set(nextHeadlightMode(this.state.mode))
    }
    update()
    {
        const previous = this.state.mode
        const mode = this.state.update(this.game.dayCycles.progress)
        if(mode !== previous) this.label()
        if(!this.mesh)
        {
            this.beam.mode.value = 0
            return
        }
        this.beam.mode.value = mode
        if(!mode) return
        this.chassis.updateWorldMatrix(true,false)
        this.beam.left.value.copy(this.origins[0]).applyMatrix4(this.chassis.matrixWorld)
        this.beam.right.value.copy(this.origins[1]).applyMatrix4(this.chassis.matrixWorld)
        this.beam.forward.value.set(1,0,0).transformDirection(this.chassis.matrixWorld)
    }
}
