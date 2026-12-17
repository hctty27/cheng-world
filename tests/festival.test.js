import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DoubleSide, Raycaster, Vector3 } from 'three/webgpu'
import { season, collection } from '../sources/maps/classic/festival/calendar.js'
import { gifts, destinations, eastHeight, grove, trailZ, snowCover } from '../sources/maps/classic/festival/layout.js'
import { buildTown } from '../sources/maps/classic/festival/town.js'
import { classicManifest } from '../sources/maps/classic/manifest.ts'

test('Christmas uses December in Shanghai and a separate save for each year',()=>{
    const at=t=>season(new Date(t+'Z'))
    assert.equal(at('2026-11-30T15:59').winter,false)
    const first=at('2026-11-30T16:00')
    assert.equal(first.winter,true)
    assert.equal(at('2026-12-31T15:59').winter,true)
    assert.equal(at('2026-12-31T16:00').winter,false)
    assert.notEqual(at('2027-12-01T08:00').key,first.key)
    const save=new Map()
    const storage={getItem:k=>save.get(k),setItem:(k,v)=>save.set(k,v)}
    const found=collection(storage,first.key,7)
    for(let i=0;i<7;i++){
        assert.ok(found.open(i))
        assert.equal(found.open(i),false)
    }
    assert.ok(collection(storage,first.key,7).complete)
    assert.ok(collection({getItem(){throw Error()},setItem(){throw Error()}},first.key,7).open(0))
})

test('eastern shore meets the original terrain at grade',async()=>{
    const bytes=await readFile(new URL('../static/terrain/terrain.glb',import.meta.url))
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
    const terrain=scene.children[0]
    terrain.material.side=DoubleSide
    for(let z=2;z<=10;z++){
        const [hit]=new Raycaster(new Vector3(78,3,z),new Vector3(0,-1,0)).intersectObject(terrain)
        assert.ok(hit && Math.abs(hit.point.y-eastHeight(78,z))<.1,JSON.stringify(hit?.point))
    }
    for(let z=2;z<=18;z++) for(let x=79;x<=125;x++) {
        assert.ok(Math.abs(eastHeight(x,z)-eastHeight(x-1,z))<.05)
    }
})

test('town terrain and shore share physics meshes, gifts and respawns are accessible',()=>{
    const town=buildTown(true)
    assert.ok(!('bridge' in town))
    for(let x=78;x<=124;x++) for(let z=2;z<=18;z++){
        const height=eastHeight(x,z)
        assert.ok(height>=0 && height<=.51)
    }
    assert.equal(town.presents.length,7)
    assert.equal(buildTown(false).presents.length,0)
    for(const mesh of [town.shore,town.land]){
        assert.ok(town.colliders.some(c=>c.parameters[0]===mesh.attributes.position.array))
    }
    for(const name in destinations) assert.ok(classicManifest.locations.some(l=>l.respawnName===name))
    for(const [x,z] of [...gifts,...Object.values(destinations).map(p=>[p.x,p.z])]){
        assert.ok(Math.abs(eastHeight(x,z)-.5)<.01)
        for(const {position:p,parameters:a,shape} of town.colliders) {
            if(shape==='trimesh')continue
            const d=shape==='cylinder'?Math.hypot(x-p.x,z-p.z)-a[1]:Math.max(Math.abs(x-p.x)-a[0],Math.abs(z-p.z)-a[2])
            assert.ok(d>1.6,JSON.stringify({x,z,p}))
        }
    }
})

test('both side islands span the mainland depth and exactly half its width',async()=>{
    const {buildRidge}=await import('../sources/maps/classic/ridgeMesh.js')
    const {bounds,terrainSize}=classicManifest
    const width=(bounds.width-terrainSize)/2
    assert.equal(width,terrainSize/2)
    for(const [sign,geometry] of [[1,buildTown(true).land],[-1,buildRidge().land]]) {
        geometry.computeBoundingBox()
        const {min,max}=geometry.boundingBox
        assert.equal(min.z,-terrainSize/2)
        assert.equal(max.z,terrainSize/2)
        assert.equal(max.x-min.x,width)
        assert.equal((min.x+max.x)/2,sign*(terrainSize+width)/2)
    }
})

test('east meadow has a continuous surface, a gradual snow line and clear sightlines',()=>{
    const {land,shore}=buildTown(true)
    for(const key of ['position','ridgeTint']){
        const left=shore.attributes[key],right=land.attributes[key]
        for(let j=0;j<=192;j++) {
            const a=3*(j*19+18),b=3*j*97
            assert.deepEqual(left.array.slice(a,a+3),right.array.slice(b,b+3))
        }
    }
    for(const [x,z] of grove) {
        assert.ok(eastHeight(x,z)>0)
        assert.ok(Math.abs(z-trailZ(x))>6)
    }
    for(let z=-12;z<25;z++){
        assert.equal(snowCover(78,z),0)
        assert.equal(snowCover(125,z),1)
        for(let x=79;x<=125;x++)
            assert.ok(Math.abs(snowCover(x,z)-snowCover(x-1,z))<.25)
    }
})
