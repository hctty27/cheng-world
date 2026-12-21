import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, Group, Mesh, Quaternion, Vector3 } from 'three/webgpu'
import { ModelCockpit } from '../sources/Game/Vehicles/ModelCockpit.js'
import { modelCockpitProfiles } from '../sources/Game/Vehicles/modelCockpitProfiles.js'

test('the native rim detaches only in driver view; its fixed trim and rear feed restore', t =>
{
    const previousDoc = globalThis.document
    globalThis.document = {
        createElement: () => ({ getContext: () => ({fillText(){},fillRect(){},beginPath(){},arc(){},stroke(){}}) })
    }
    t.after(() => {globalThis.document = previousDoc})
    const chassis=new Group(), factory=new Group()
    chassis.add(factory)
    const wheel=new Mesh(new BoxGeometry(.02,.1,.15))
    wheel.name='modelFactorySteeringWheel'
    factory.add(wheel)
    const stockMirror=new Mesh(new BoxGeometry(.01,.02,.12))
    stockMirror.name='modelFactoryMirrorGlass'
    factory.add(stockMirror)
    const cockpit=new ModelCockpit(chassis,modelCockpitProfiles.roadster)
    const sentinel = {}, calls=[]
    const renderer={
        getRenderTarget:()=>sentinel, setRenderTarget:v=>calls.push(v),
        render:()=>assert.equal(chassis.visible,false)
    }
    const game={ticker:{elapsed:1,delta:.016},quality:{level:1},physicalVehicle:{
        renderPose:{position:new Vector3(),quaternion:new Quaternion()}},rendering:{renderer},scene:new Group()}
    assert.equal(wheel.parent,factory)
    cockpit.update(game,0,.4,12)
    assert.equal(wheel.parent,cockpit.pivot)
    assert.equal(cockpit.kmh,43)
    assert.ok(cockpit.angle>0)
    assert.equal(stockMirror.visible,false)
    cockpit.renderMirror(game)
    cockpit.renderMirror(game)
    assert.equal(chassis.visible,true)
    assert.deepEqual(calls,[cockpit.mirror.target,sentinel])
    assert.equal(cockpit.mirror.target.width,96)
    assert.ok(cockpit.cluster.mesh.position.z > 0)
    assert.ok(cockpit.mapScreen.mesh.position.z > 0)
    assert.ok(cockpit.mirror.mesh.position.z > 0)
    const uv = cockpit.mirror.mesh.geometry.getAttribute('uv')
    assert.equal(uv.getX(0),1)
    assert.equal(uv.getY(0),0)
    cockpit.active=false
    assert.equal(wheel.parent,factory)
    assert.equal(stockMirror.visible,true)
    assert.equal(cockpit.angle,0)
    cockpit.dispose()
    assert.equal(factory.children.length,2)
})

test('a missing native rim falls back to the correct yoke without leaking geometry', t =>
{
    const previousDoc=globalThis.document
    globalThis.document={createElement:()=>({getContext:()=>({})})}
    t.after(()=>{globalThis.document=previousDoc})
    const chassis=new Group()
    const cockpit=new ModelCockpit(chassis,modelCockpitProfiles.vision)
    assert.equal(cockpit.hasGeneratedWheel,true)
    assert.ok(cockpit.pivot.getObjectByName('generatedWheelRim'))
    assert.ok(cockpit.root.getObjectByName('modelFixedSteeringColumn'))
    cockpit.dispose()
    assert.equal(chassis.children.length,0)
})
