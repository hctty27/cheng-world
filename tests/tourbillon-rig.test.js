import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco from 'draco3dgltf'
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { rigTourbillon, tourbillonFit } from '../sources/Game/Vehicles/rigTourbillon.js'
import { tourbillonCabinParts } from '../sources/Game/Vehicles/tourbillonCabinParts.js'
import { TourbillonSteering } from '../sources/Game/Vehicles/TourbillonSteering.js'

const pieces = ['00','01'].map(n => new URL(`../local-assets/tourbillon/bugatti-tourbillon.glb.${n}`,import.meta.url))

test('compressed Tourbillon keeps its actual authored paint/readable provenance and one spinning wheel with static brakes', { skip: !pieces.every(existsSync) }, async () =>
{
    const blob = Buffer.concat(pieces.map(p => readFileSync(p)))
    assert.equal(createHash('sha256').update(blob).digest('hex'), 'a56f9776fb6398f7a805a5d1fab48f95ba34f009df195ccf9fe61480ea5b3823')
    const jsonSize = blob.readUInt32LE(12)
    const metadata = JSON.parse(blob.subarray(20, 20 + jsonSize).toString('utf8'))
    assert.match(metadata.asset.extras.author, /Ddiaz Design/)
    assert.match(metadata.asset.extras.license, /CC-BY-NC-SA/)
    const paint = metadata.materials.find(m => /Paint_Material1/i.test(m.name))
    assert.ok(paint.pbrMetallicRoughness.baseColorFactor[2] > paint.pbrMetallicRoughness.baseColorFactor[0])

    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
        .registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() })
    const doc = await io.readBinary(blob)
    const materialMap = new Map()
    function copyNode(node, parent)
    {
        const group = new Group()
        group.name = node.getName().replaceAll(' ', '_')
        group.position.fromArray(node.getTranslation())
        group.rotation.set(0,0,0)
        group.quaternion.fromArray(node.getRotation())
        group.scale.fromArray(node.getScale())
        parent.add(group)
        for(const prim of node.getMesh()?.listPrimitives() ?? [])
        {
            const geometry = new BufferGeometry()
            const semantics = { POSITION:'position',NORMAL:'normal',TEXCOORD_0:'uv',TEXCOORD_1:'uv1',COLOR_0:'color',TANGENT:'tangent' }
            for(const semantic of prim.listSemantics())
            {
                if(!semantics[semantic]) continue
                const data = prim.getAttribute(semantic)
                geometry.setAttribute(semantics[semantic], new BufferAttribute(data.getArray(), data.getElementSize(), data.getNormalized()))
            }
            const indices = prim.getIndices()
            if(indices) geometry.setIndex(new BufferAttribute(indices.getArray(),1))
            const source = prim.getMaterial()
            if(!materialMap.has(source))
            {
                const m = new MeshStandardMaterial()
                m.name = source.getName()
                m.transparent = source.getAlphaMode() === 'BLEND'
                m.alphaTest = source.getAlphaMode() === 'MASK' ? source.getAlphaCutoff() : 0
                materialMap.set(source,m)
            }
            group.add(new Mesh(geometry,materialMap.get(source)))
        }
        for(const child of node.listChildren())copyNode(child,group)
    }
    const src = new Group()
    for(const root of doc.getRoot().getDefaultScene().listChildren())copyNode(root,src)
    assert.equal(src.getObjectsByProperty('isMesh',true).length,1240)
    const rig = rigTourbillon(src,tourbillonFit)
    const chassis = rig.getObjectByName('chassis')
    const wheel = rig.getObjectByName('wheelCylinder')
    assert.ok(chassis.getObjectByName('bodyPainted'))
    const moving = wheel.getObjectsByProperty('isMesh',true)
    const body = chassis.getObjectsByProperty('isMesh',true)
    assert.ok(moving.length >= 1 && moving.length <= 3, `wheel draw count ${moving.length}`)
    assert.ok(body.length < 40,`body draw count ${body.length}`)
    assert.ok(moving.every(mesh => !/Calliper/.test(mesh.material.name)))
    assert.ok(body.some(mesh => /Calliper/.test(mesh.material.name)))
    assert.ok(!body.some(mesh => /3DWheel1A/.test(mesh.material.name)))
    assert.ok(body.filter(mesh => /Window/.test(mesh.material.name)).length >= 2)
    const panes = chassis.getObjectsByProperty('name',tourbillonCabinParts.windshield)
    const ring = chassis.getObjectByName(tourbillonCabinParts.steeringWheel)
    assert.equal(panes.length,2)
    assert.ok(panes.every(pane => pane.geometry.index.count>100 && pane.parent.geometry.index.count>100))
    assert.ok(ring.geometry.index.count>1000)
    assert.match(ring.parent.material.name,/InteriorA_Material1/)
    const anchor=ring.parent
    const steering=new TourbillonSteering(chassis)
    assert.equal(steering.parts.length,1)
    assert.equal(ring.parent,steering.wheel)
    steering.update(.4,.1)
    assert.ok(Math.abs(steering.angle)>.5)
    assert.equal(anchor.parent.name.includes('Interior'),true)
    steering.dispose()
    assert.equal(ring.parent,anchor)
    const wheelCenter = new Box3().setFromObject(wheel).getCenter(new Vector3())
    assert.ok(wheelCenter.length() < .002, `uncentered canonical wheel ${wheelCenter.toArray()}`)
})
