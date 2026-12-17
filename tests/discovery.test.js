import test from 'node:test'
import assert from 'node:assert/strict'
import {classicSpawns} from '../sources/maps/classic/spawns.js'

function setup(storage){
    const spawns=classicSpawns([], 'landing',storage)
    spawns.items.set('landing',{name:'landing',position:{x:39,y:4,z:38},rotation:0})
    return spawns
}

function sample(x,y,z,contacts=4,ground=y-1.1){
    return {
        position:{x,y,z},previousPosition:{x,y,z},upward:{y:1},
        wheels:{inContactCount:contacts,items:Array.from({length:4},(_,i)=>({
            inContact:i<contacts,contactPoint:{x,y:ground,z}
        }))}
    }
}

test('only actual landings unlock travel, independently and once per island',()=>{
    const data=new Map()
    const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
    const spawns=setup(storage)
    const seen=[]
    spawns.onDiscovery=side=>seen.push(side)
    assert.ok(spawns.canVisit('landing'))
    assert.ok(!spawns.canVisit('ridge') && !spawns.canVisit('town'))
    for(const car of [sample(135,2,6,0),sample(135,1.6,6,1),sample(135,1.6,6,4,-.3)]){
        spawns.afterStep(car,{})
        assert.ok(!spawns.canVisit('town'))
        assert.equal(spawns.getClosest(car.position).name,'landing')
    }
    spawns.afterStep(sample(135,1.6,6),{})
    assert.ok(spawns.canVisit('post') && setup(storage).canVisit('lake'))
    assert.ok(!setup(storage).canVisit('ridge'))
    spawns.afterStep(sample(39,1.1,38),{})
    spawns.afterStep(sample(135,1.6,6),{})
    spawns.afterStep(sample(-104,2.35,17),{})
    assert.ok(setup(storage).canVisit('ridge'))
    assert.deepEqual(seen,['east','west'])
})

test('a failed crossing returns to the last safe island even without browser storage',()=>{
    const fail=()=>{throw Error('Disabled storage')}
    const spawns=setup({getItem:fail,setItem:fail})
    spawns.afterStep(sample(135,1.6,6),{})
    const car=sample(-98,-.42,17)
    const moves=[]
    car.moveTo=p=>moves.push(p)
    for(let i=0;i<15;i++)spawns.afterStep(car,{})
    assert.equal(moves.length,1)
    assert.ok(moves[0].x>96)
    assert.ok(!spawns.canVisit('ridge') && spawns.canVisit('town'))
})
