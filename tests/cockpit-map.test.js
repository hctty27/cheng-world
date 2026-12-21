import test from 'node:test'
import assert from 'node:assert/strict'
import { CockpitMap } from '../sources/Game/Vehicles/CockpitMap.js'

test('cockpit map renders before optional respawn markers receive their coordinates', () =>
{
    const calls=[]
    const image={}
    const ctx=new Proxy({canvas:{width:419,height:384}},{
        get(target,prop){return prop in target ? target[prop] : (...args)=>calls.push([prop,...args])}
    })
    const texture={}, map=new CockpitMap({ctx,texture})
    const game={
        map:{artwork:{get:()=>image},worldToMap:()=>({x:.5,y:.5})},
        physicalVehicle:{position:null,renderPose:{position:{x:0,z:0}}},
        terrain:{size:100}, ticker:{elapsed:1},
        respawns:{items:new Map([
            ['pending',{name:'pending',position:null}],
            ['existing',{name:'existing',position:{x:2,z:-9}}]
        ])},
        i18n:{language:'en',t:()=> 'Ready'}
    }
    assert.doesNotThrow(()=>map.update(game,0))
    assert.equal(texture.needsUpdate,true)
    assert.ok(calls.some(([f,i])=>f==='drawImage'&&i===image))
    assert.ok(calls.some(([f,s])=>f==='strokeText'&&s==='Ready'))
})
