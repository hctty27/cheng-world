import { Vector3 } from 'three/webgpu'
import { color, float, mix, uv, vec4 } from 'three/tsl'
import { HeadlightMode } from './headlightMode.js'

// SU7 Pro's original front-light mesh uses a shared atlas. Only the
// small native projector regions are allowed to emit, never the housing,
// rear lights, glass or the body. Leave the original shader at mode zero.
export const proHeadlightMesh = /SM_FrontKit.*_Base_032_.*MAT_Lights_216/i
export const proProjectorRegions = [[.58,.697,.799,.891],[.81,.955,.653,.768]]
const lampOrigins = [new Vector3(1.585,-.542,-.51),new Vector3(1.585,-.542,.51)]

export class Headlights
{
    constructor(game)
    {
        this.game = game
        this.state = new HeadlightMode(game.dayCycles.progress)
        this.beam = game.lighting.headlights
        this.button = game.domElement.querySelector('.js-headlight-trigger')
        this.status = this.button.querySelector('span')
        this.button.addEventListener('click', () => {
            if(game.inputs.checkCategory(game.inputs.actions.get('headlights'))) this.cycle()
        })
        game.inputs.addActions([{ name: 'headlights', categories: ['wandering','racing'], keys: ['Keyboard.KeyL'] }])
        game.inputs.events.on('headlights', action => { if(action.trigger === 'start') this.cycle() })
        game.i18n.events.on('change', () => this.label())
    }

    mount(chassis, vehicle)
    {
        if(this.mesh)
        {
            this.mesh.material = this.original
            this.material.dispose()
        }
        this.mesh = null
        this.chassis = chassis
        this.beam.mode.value = 0
        if(vehicle.inlineCabin?.profile === 'su7-pro')
        {
            this.mesh = chassis.getObjectsByProperty('isMesh',true).find(mesh => proHeadlightMesh.test(mesh.name))
            if(this.mesh)
            {
                this.original = this.mesh.material
                // The converted atlas material is shared with other original
                // lamp meshes. Override only this one mesh's output.
                this.material = this.original.clone()
                const originalOutput = this.original.outputNode
                const masks = proProjectorRegions.map(([u0,u1,v0,v1]) =>
                    uv().x.greaterThanEqual(u0).and(uv().x.lessThanEqual(u1))
                    .and(uv().y.greaterThanEqual(v0)).and(uv().y.lessThanEqual(v1)))
                const power = masks[0].select(float(1),masks[1].select(this.beam.mode.greaterThan(1.5).select(float(1),float(.36)),float(0)))
                    .mul(this.beam.mode.greaterThan(.5).select(float(1),float(0)))
                const lit = mix(originalOutput.rgb, color('#fff5e6').mul(2.4), power)
                this.material.outputNode = vec4(lit,originalOutput.a)
                this.mesh.material = this.material
            }
        }
        this.button.hidden = !this.mesh
        this.label()
    }
    label()
    {
        const mode = ['off','low','high'][this.state.mode]
        this.button.dataset.beam = mode
        const key = ['headlights.off','headlights.low','headlights.high'][this.state.mode]
        this.game.i18n.bind(this.status,key)
        const label = this.game.i18n.t(key) + ' · ' + this.game.i18n.t('headlights.switch') + ' (L)'
        this.button.title = label
        this.button.setAttribute('aria-label',label)
    }
    cycle()
    {
        if(!this.mesh) return
        this.state.update(this.game.dayCycles.progress)
        this.state.cycle()
        this.label()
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
        this.beam.left.value.copy(lampOrigins[0]).applyMatrix4(this.chassis.matrixWorld)
        this.beam.right.value.copy(lampOrigins[1]).applyMatrix4(this.chassis.matrixWorld)
        this.beam.forward.value.set(1,0,0).transformDirection(this.chassis.matrixWorld)
    }
}
