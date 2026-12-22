import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HeadlightMode, isHeadlightNight } from '../sources/Game/Vehicles/headlightMode.js'
import { dayCycleIntervals, dayCycleStops } from '../sources/Game/Cycles/dayCycleTiming.js'
import { proHeadlightMesh, proProjectorRegions } from '../sources/Game/Vehicles/Headlights.js'

test('automatic headlight defaults, one-button cycle and manual override', () => {
    const night = dayCycleIntervals.find(interval => interval.name === 'night')
    const mode = new HeadlightMode(.1)
    assert.equal(mode.mode,0)
    assert.equal(mode.cycle(),1)
    assert.equal(mode.cycle(),2)
    assert.equal(mode.update(.20),2)
    assert.equal(mode.cycle(),0)
    assert.equal(isHeadlightNight(night.start),true)
    assert.equal(mode.update(night.start),1)
    assert.equal(mode.cycle(),2)
    assert.equal(mode.cycle(),0)
    assert.equal(mode.update(.5),0)
    assert.equal(mode.cycle(),1)
    assert.equal(mode.update(night.end),1,'remain lit through dawn')
    assert.equal(mode.update(dayCycleStops.at(-1)[1]),0)
    assert.equal(new HeadlightMode(.5).mode,1)
    assert.equal(mode.update(.9),0)
    assert.equal(mode.update(.01),0)
})
test('only the original Pro front lamp can receive a projector shader',()=>{
    assert.ok(proHeadlightMesh.test('SM_FrontKit_0000_009_SM_FrontKit_0000_009_MAT_CarPaint_SU7_Base_032_untitledMAT_Lights_216_0'))
    assert.ok(!proHeadlightMesh.test('SM_RearKit_Base_059_MAT_Lights_216'))
    assert.ok(!proHeadlightMesh.test('SM_FrontKit_Base_033_Light_glass'))
    assert.equal(proProjectorRegions.length,2)
})

test('switching vehicles restores the original lamp without touching other materials', async () => {
    const { Group, Mesh, BoxGeometry, MeshBasicNodeMaterial, Vector3 } = await import('three/webgpu')
    const { vec4, uniform } = await import('three/tsl')
    const { Headlights } = await import('../sources/Game/Vehicles/Headlights.js')
    const source = new MeshBasicNodeMaterial({ outputNode: vec4(.2,.2,.2,1) })
    const chassis = new Group()
    const lamp = new Mesh(new BoxGeometry(),source)
    lamp.name = 'SM_FrontKit_Base_032_MAT_Lights_216'
    const tail = new Mesh(new BoxGeometry(),source)
    tail.name = 'SM_RearKit_Base_059_MAT_Lights_216'
    chassis.add(lamp,tail)
    const ui={headlightsAvailable:false,headlightsMode:0}
    const beam={mode:uniform(0),left:uniform(new Vector3()),right:uniform(new Vector3()),forward:uniform(new Vector3())}
    const game={lighting:{headlights:beam},dayCycles:{progress:.5},options:{ui},
        inputs:{addActions(){},events:{on(){}}},i18n:{t:k=>k,bind(){},events:{on(){}}}}
    const headlight = new Headlights(game)
    headlight.mount(chassis,{inlineCabin:{profile:'su7-pro'}})
    headlight.update()
    assert.notEqual(lamp.material,source)
    assert.equal(tail.material,source)
    assert.equal(beam.mode.value,1)
    assert.equal(ui.headlightsAvailable,true)
    assert.equal(ui.headlightsMode,1)
    headlight.cycle()
    headlight.update()
    assert.equal(beam.mode.value,2)
    assert.equal(ui.headlightsMode,2)
    headlight.set(0)
    assert.equal(beam.mode.value,0)
    assert.equal(ui.headlightsMode,0)
    headlight.mount(new Group(),{inlineCabin:{profile:'yu7'}})
    assert.equal(lamp.material,source)
    assert.equal(tail.material,source)
    assert.equal(beam.mode.value,0)
    assert.equal(ui.headlightsAvailable,false)
})
