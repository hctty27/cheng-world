import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DoubleSide, Raycaster, Vector3 } from 'three/webgpu'
import { createMapProjection } from '../sources/world/map/MapProjection.ts'
import { classicManifest } from '../sources/maps/classic/manifest.ts'
import { classicSpawns } from '../sources/maps/classic/spawns.js'
import { route, woodland, nearestRoad, ridgeGround, stops } from '../sources/maps/classic/ridge.js'
import { buildRidge } from '../sources/maps/classic/ridgeMesh.js'

test('western island extends the map without stretching the original terrain', () => {
    const project = createMapProjection(classicManifest.bounds)
    assert.equal(classicManifest.terrainSize,192)
    for(const {p} of route) {
        const uv = project(p)
        assert.ok(uv.x>0 && uv.x<1 && uv.y>0 && uv.y<1)
        assert.ok(Math.abs(ridgeGround(p)-p.y)<.001)
    }
    assert.equal(ridgeGround({x:39,z:38}),0)
    for(const [name,{p}] of Object.entries(stops)) {
        const point = classicSpawns([],name).getDefault()
        assert.equal(point.position.y,p.y+4)
        assert.ok(classicManifest.locations.some(l => l.respawnName===name))
    }
})

test('road has no inverted triangles and forest stays clear of both lanes', () => {
    const {road,colliders} = buildRidge()
    const points = road.attributes.position
    assert.equal(colliders.at(-1).parameters[0],points.array)
    for(let i=0;i<road.index.count;i+=3) {
        const [a,b,c]=[0,1,2].map(j=>new Vector3().fromBufferAttribute(points,road.index.getX(i+j)))
        assert.ok(b.sub(a).cross(c.sub(a)).y>0)
    }
    const trees = woodland()
    assert.deepEqual(trees,woodland())
    assert.ok(trees.length>80)
    for(const tree of trees) assert.ok(nearestRoad(tree.x,tree.z).margin>1.5)
})

test('both takeoffs start on the mainland and end before open water',async()=>{
    const bytes = await readFile(new URL('../static/terrain/terrain.glb',import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
    const terrain = scene.children[0]
    terrain.material.side=DoubleSide
    const {crests}=buildRidge()
    const {jumps}=await import('../sources/maps/classic/leaps.js')
    for(const {sign,z} of jumps){
        for(const dz of [-2,0,2]){
            const [hit]=new Raycaster(new Vector3(sign*73,5,z+dz),new Vector3(0,-1,0)).intersectObject(terrain)
            assert.ok(hit && Math.abs(hit.point.y)<.12,JSON.stringify(hit?.point))
        }
    }
    assert.ok( crests.attributes.position.array.every((v,i)=>i%3!==0 || Math.abs(v)<=84) )
    assert.equal(classicManifest.locations.some(l=>l.respawnName==='westBridge'),false)
})

test('retired pier is absent and the main spawn stays at landing', () => {
    assert.equal(classicManifest.defaultSpawn,'landing')
    assert.equal(classicManifest.locations.some(item=>item.respawnName==='pier'),false)
    assert.equal(classicSpawns([],'pier').getDefault(),undefined)
})

test('both outer shores have clear water on the inner edge',async()=>{
    const {buildTown}=await import('../sources/maps/classic/festival/town.js')
    for(const [mesh,x] of [[buildRidge().land,-96],[buildTown(true).land,96]]){
        const pos=mesh.attributes.position
        for(let i=0;i<pos.count;i++)if(pos.getX(i)===x)assert.ok(pos.getY(i)<-.3)
    }
})
