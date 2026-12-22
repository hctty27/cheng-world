import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import * as T from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { vec4, uniform } from 'three/tsl'
import { rigYu7 } from '../sources/Game/Vehicles/rigYu7.js'
import { rigSu7Ultra } from '../sources/Game/Vehicles/rigSu7Ultra.js'
import { yu7, su7Ultra } from '../sources/data/vehicles.js'
import { headlightProfiles } from '../sources/Game/Vehicles/headlightParts.js'
import { Headlights } from '../sources/Game/Vehicles/Headlights.js'

test('the shipped Ultra and YU7 light only native front projector geometry',async()=>{
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco.createDecoderModule()})
    const assets = [
        [su7Ultra,rigSu7Ultra,readFileSync(new URL('../local-assets/xiaomi-su7-ultra.glb',import.meta.url))],
        [yu7,rigYu7,Buffer.concat(['00','01','02','03'].map(i=>readFileSync(new URL('../local-assets/yu7/xiaomi-yu7-2025.glb.'+i,import.meta.url))))]
    ]
    const source=new MeshBasicNodeMaterial({outputNode:vec4(.2,.2,.2,1)})
    const ui={headlightsAvailable:false,headlightsMode:0}
    const beam={mode:uniform(0),left:uniform(new T.Vector3()),right:uniform(new T.Vector3()),forward:uniform(new T.Vector3())}
    const game={lighting:{headlights:beam},dayCycles:{progress:.5},options:{ui},inputs:{addActions(){},events:{on(){}}}}
    const controller=new Headlights(game)
    for(const [spec,rig,bytes] of assets)
    {
        const doc=await io.readBinary(bytes),root=new T.Group()
        function copy(n,parent)
        {
            const group=new T.Group()
            group.name=n.getName()
            new T.Matrix4().fromArray(n.getMatrix()).decompose(group.position,group.quaternion,group.scale)
            parent.add(group)
            for(const primitive of n.getMesh()?.listPrimitives()??[])
            {
                const g=new T.BufferGeometry()
                g.setAttribute('position',new T.BufferAttribute(primitive.getAttribute('POSITION').getArray(),3))
                const uv=primitive.getAttribute('TEXCOORD_0')
                if(uv) g.setAttribute('uv',new T.BufferAttribute(uv.getArray(),2))
                if(primitive.getIndices())g.setIndex(new T.BufferAttribute(primitive.getIndices().getArray(),1))
                const mesh=new T.Mesh(g,source)
                mesh.name=group.name
                group.add(mesh)
            }
            for(const child of n.listChildren())copy(child,group)
        }
        for(const n of doc.getRoot().getDefaultScene().listChildren())copy(n,root)
        const chassis=rig(root,spec.fit).getObjectByName('chassis')
        const meshes=chassis.getObjectsByProperty('isMesh',true)
        const original=meshes.find(m=>headlightProfiles[spec.inlineCabin.profile].mesh.test(m.name))
        assert.ok(original)
        const geometry=original.geometry
        controller.mount(chassis,spec)
        controller.update()
        assert.equal(ui.headlightsAvailable,true)
        assert.equal(beam.mode.value,1)
        assert.equal(controller.mesh,original)
        assert.notEqual(original.geometry,geometry)
        assert.notEqual(original.material,source)
        assert.ok(meshes.every(m=>m===original||m.material===source))
        const mask=original.geometry.getAttribute('nativeProjectorMask')
        const position=original.geometry.getAttribute('position')
        const totals={left:[0,0],right:[0,0]}
        for(let i=0;i<position.count;i++)
        {
            if(!mask.getX(i)&&!mask.getY(i))continue
            const p=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(original.matrixWorld)
            assert.ok(p.x>1.30,'rear body and tail must never emit')
            totals[p.z<0?'left':'right'][0]+=mask.getX(i)
            totals[p.z<0?'left':'right'][1]+=mask.getY(i)
        }
        assert.ok(totals.left.every(n=>n>=20)&&totals.right.every(n=>n>=20))
        assert.deepEqual(totals.left,totals.right)
        controller.set(2)
        assert.equal(beam.mode.value,2)
        controller.mount(new T.Group(),{})
        assert.equal(original.material,source)
        assert.equal(original.geometry,geometry)
        controller.state.mode=1
    }
})
