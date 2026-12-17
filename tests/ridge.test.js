import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DoubleSide, Raycaster, Vector3 } from 'three/webgpu'
import { createMapProjection } from '../sources/world/map/MapProjection.ts'
import { classicManifest } from '../sources/maps/classic/manifest.ts'
import { classicSpawns } from '../sources/maps/classic/spawns.js'
import { bridge, route, woodland, nearestRoad, ridgeGround, stops } from '../sources/maps/classic/ridge.js'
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

test('the flared mainland entrance meets existing terrain at wheel height', async () => {
    const bytes = await readFile(new URL('../static/terrain/terrain.glb',import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
    const terrain = scene.children[0]
    terrain.material.side = DoubleSide
    for(const {p,side} of [bridge[0]]) {
        for(const offset of [-9,-6,-3,0,3,6,9]) {
            const origin = p.clone().addScaledVector(side,offset).setY(3)
            const [hit] = new Raycaster(origin,new Vector3(0,-1,0)).intersectObject(terrain)
            assert.ok(hit && Math.abs(p.y-hit.point.y)<.08, JSON.stringify(hit?.point))
        }
    }
})

test('West Bay Bridge has two flush, open junctions and no obstructing guardrails', () => {
    const {colliders} = buildRidge()
    const landing = bridge.at(-1)
    assert.ok(Math.abs(landing.p.x - (route[0].p.x + route[0].width)) < .001)
    assert.ok(Math.abs(landing.p.y-route[0].p.y)<.001)
    assert.ok(route[0].p.distanceTo(route.at(-1).p)<.001)
    for(const row of [bridge[0],landing]) {
        assert.ok(row.width>8)
        assert.ok(!colliders.some(c=>c.shape==='cuboid' && Math.abs(c.position.x-row.p.x)<1 && Math.abs(c.position.z-row.p.z)<8))
    }
    for(const {p} of bridge) assert.ok(Math.abs(ridgeGround(p)-p.y)<.001)
})

test('retired pier is absent and the main spawn stays at landing', () => {
    assert.equal(classicManifest.defaultSpawn,'landing')
    assert.equal(classicManifest.locations.some(item=>item.respawnName==='pier'),false)
    assert.equal(classicSpawns([],'pier').getDefault(),undefined)
})

test('western approaches share the island edge and keep the central channel open',()=>{
    const {land,banks,colliders}=buildRidge()
    const bank=banks.attributes.position
    assert.ok(colliders.some(c=>c.parameters[0]===bank.array))
    for(let j=0;j<=52;j++){
        const i=j*54
        const islandEdge=(bank.getZ(i)+96)*97+96
        assert.equal(bank.getY(i),land.attributes.position.getY(islandEdge))
        assert.ok(bank.getY(i+20)<-.3)
    }
    for(const {p,side,width} of bridge) {
        for(const sign of [-1,0,1]){
            const edge=p.clone().addScaledVector(side,width*sign)
            const i=(Math.round(edge.z)+28)*54+Math.round(edge.x)+96
            if(edge.x>=-96 && edge.x<=-43)assert.ok(bank.getY(i)<edge.y)
        }
    }
})
