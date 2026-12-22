import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync,readdirSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { vec4, uniform } from 'three/tsl'
import { rigYu7 } from '../sources/Game/Vehicles/rigYu7.js'
import { rigSu7Ultra } from '../sources/Game/Vehicles/rigSu7Ultra.js'
import { rigSu7Pro } from '../sources/Game/Vehicles/rigSu7Pro.js'
import { yu7, su7Ultra, su7Pro } from '../sources/data/vehicles.js'
import { tailLightProfiles } from '../sources/Game/Vehicles/tailLightParts.js'
import { TailLights,tailLightLevel,hasBrakeDemand } from '../sources/Game/Vehicles/TailLights.js'
import { Headlights } from '../sources/Game/Vehicles/Headlights.js'

test('day, night, brake and brake release are independent of idle parking and headlights',()=>{
    assert.equal(tailLightLevel(.1,false),0)
    assert.equal(tailLightLevel(.5,false),.22)
    assert.equal(tailLightLevel(.1,true),1)
    assert.equal(tailLightLevel(.5,true),1)
    assert.equal(tailLightLevel(.5,false),.22)
    assert.equal(tailLightLevel(.9,false),0)
    assert.equal(hasBrakeDemand({braking:1,accelerating:0},{speed:0,goingForward:true}),true)
    assert.equal(hasBrakeDemand({braking:0,accelerating:-1},{speed:1,goingForward:true}),true)
    assert.equal(hasBrakeDemand({braking:0,accelerating:-1},{speed:.1,goingForward:true}),false)
    assert.equal(hasBrakeDemand({braking:0,accelerating:-1},{speed:1,goingForward:false}),false)
    assert.equal(hasBrakeDemand({braking:0,accelerating:0},{speed:1,goingForward:true}),false)
})

test('all three shipped native rear light meshes are masked across the center and sides, no high lamp',async()=>{
    globalThis.self ??= globalThis
    globalThis.createImageBitmap=async()=>({width:2,height:2,close(){}})
    const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco.createDecoderModule()})
    const proFolder=new URL('../local-assets/su7-pro/',import.meta.url)
    const assets=[
        [su7Pro,rigSu7Pro,Buffer.concat(readdirSync(proFolder).filter(n=>/\.glb\.\d+$/.test(n)).sort().map(n=>readFileSync(new URL(n,proFolder))))],
        [su7Ultra,rigSu7Ultra,readFileSync(new URL('../local-assets/xiaomi-su7-ultra.glb',import.meta.url))],
        [yu7,rigYu7,Buffer.concat(['00','01','02','03'].map(i=>readFileSync(new URL('../local-assets/yu7/xiaomi-yu7-2025.glb.'+i,import.meta.url))))]
    ]
    const source=new MeshBasicNodeMaterial({outputNode:vec4(.2,.2,.2,1)})
    const beam={mode:uniform(0),left:uniform(new T.Vector3()),right:uniform(new T.Vector3()),forward:uniform(new T.Vector3())}
    const game={lighting:{headlights:beam},dayCycles:{progress:.5},player:{braking:0,accelerating:0},physicalVehicle:{speed:0,goingForward:true},
        options:{ui:{}},inputs:{addActions(){},events:{on(){}}}}
    const front=new Headlights(game),tail=new TailLights(game)
    for(const [spec,rig,bytes] of assets)
    {
        let root=new T.Group()
        if(spec===su7Pro)root=(await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')).scene
        else
        {
            const doc=await io.readBinary(bytes)
            function copy(n,parent)
            {
                const group=new T.Group();group.name=n.getName()
                new T.Matrix4().fromArray(n.getMatrix()).decompose(group.position,group.quaternion,group.scale)
                parent.add(group)
                for(const primitive of n.getMesh()?.listPrimitives()??[])
                {
                    const g=new T.BufferGeometry()
                    g.setAttribute('position',new T.BufferAttribute(primitive.getAttribute('POSITION').getArray(),3))
                    const uv=primitive.getAttribute('TEXCOORD_0')
                    if(uv)g.setAttribute('uv',new T.BufferAttribute(uv.getArray(),2))
                    if(primitive.getIndices())g.setIndex(new T.BufferAttribute(primitive.getIndices().getArray(),1))
                    const mesh=new T.Mesh(g,source);mesh.name=group.name;group.add(mesh)
                }
                for(const child of n.listChildren())copy(child,group)
            }
            for(const n of doc.getRoot().getDefaultScene().listChildren())copy(n,root)
        }
        const chassis=rig(root,spec.fit).getObjectByName('chassis')
        const meshes=chassis.getObjectsByProperty('isMesh',true)
        for(const mesh of meshes)mesh.material=source
        const original=meshes.map(mesh=>[mesh,mesh.geometry])
        front.mount(chassis,spec)
        assert.ok(front.mesh)
        front.set(0)
        tail.mount(chassis,spec)
        assert.equal(tail.parts.length,tailLightProfiles[spec.inlineCabin.profile].length,spec.id)
        assert.equal(tail.level.value,.22)
        assert.equal(beam.mode.value,0,'headlights can stay switched off')
        const totals={left:0,center:0,right:0}
        for(const {mesh,geometry} of tail.parts)
        {
            const mask=geometry.getAttribute('nativeTailMask')
            const positions=geometry.getAttribute('position')
            for(let i=0;i<positions.count;i++)
            {
                if(!mask.getX(i))continue
                const p=new T.Vector3().fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld)
                assert.ok(p.x < -1.4 && p.y < -.26 && p.y > -.46,'only tail emitter rows, not high or low reflector lamps')
                totals[p.z<-.28?'left':p.z>.28?'right':'center']++
            }
        }
        assert.ok(Object.values(totals).every(n=>n>5),JSON.stringify({spec:spec.id,totals}))
        game.player.braking=1;tail.update();assert.equal(tail.level.value,1)
        game.player.braking=0;tail.update();assert.equal(tail.level.value,.22)
        game.dayCycles.progress=.1;tail.update();assert.equal(tail.level.value,0)
        game.dayCycles.progress=.5
        tail.unmount()
        front.mount(new T.Group(),{})
        assert.ok(original.every(([mesh,geometry])=>mesh.geometry===geometry&&mesh.material===source),'restore both layers on vehicle switch')
    }
})
