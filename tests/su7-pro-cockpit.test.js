import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { rigSu7Pro } from '../sources/Game/Vehicles/rigSu7Pro.js'
import { Su7ProCockpit } from '../sources/Game/Vehicles/Su7ProCockpit.js'
import { su7ProCabinParts } from '../sources/Game/Vehicles/su7ProCabinParts.js'
import { su7Pro } from '../sources/data/vehicles.js'

test('The shipped Pro asset has a clear driver seat, independent steering and native displays', async () =>
{
    globalThis.self ??= globalThis
    globalThis.createImageBitmap = async () => ({ width: 2, height: 2, close() {} })
    globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {} }) }) }
    const folder = new URL('../local-assets/su7-pro/', import.meta.url)
    const files = (await readdir(folder)).filter(name => /\.glb\.\d+$/.test(name)).sort()
    assert.equal(files.length, 12)
    const glb = Buffer.concat(await Promise.all(files.map(file => readFile(new URL(file, folder)))))
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer, '')
    const chassis = rigSu7Pro(scene, su7Pro.fit).getObjectByName('chassis')
    const wheel = chassis.getObjectByName(su7ProCabinParts.wheel)
    const glass = chassis.getObjectByName(su7ProCabinParts.windshield)
    assert.equal(wheel.children.length, 2)
    assert.ok(glass)
    assert.ok(chassis.getObjectByName('SU7_Pro_Rear_Wing'))

    const [z,y,x] = su7Pro.inlineCabin.eye
    const head = new Vector3(-x,y,z)
    chassis.updateWorldMatrix(true,true)
    const probeMaterial = new MeshBasicMaterial({side:DoubleSide})
    const surfaces = chassis.getObjectsByProperty('isMesh', true).map(mesh =>
    {
        const probe = new Mesh(mesh.geometry, probeMaterial)
        probe.name = mesh.name
        probe.matrixWorld.copy(mesh.matrixWorld)
        return probe
    })
    for(const slope of [0, -.13])
    {
        const ray = new Raycaster(head, new Vector3(1,slope,0).normalize())
        const hits = ray.intersectObjects(surfaces)
        assert.equal(hits[0]?.object.name, su7ProCabinParts.windshield)
    }
    probeMaterial.dispose()

    const cabin = new Su7ProCockpit(chassis)
    assert.equal(cabin.mirrors.feeds.length,2)
    const left = cabin.mirrors.feeds.find(feed => feed.kind === 'left')
    assert.equal(left.mount.name, 'su7ProLeftDoorMirror')
    assert.ok(left.offset.z < -.6 && left.back.x < -.9 && left.back.z < 0)
    left.glass.geometry.computeBoundingBox()
    const lens = left.glass.geometry.boundingBox
    assert.ok(lens.max.z < -.60 && lens.min.z < -.73 && lens.max.y - lens.min.y > .07)
    assert.ok(left.glass.geometry.attributes.position.count >= 100)
    assert.ok(left.frame.geometry.index.count - left.housing.index.count === left.glass.geometry.attributes.position.count)
    const lensCenter = lens.getCenter(new Vector3())
    const mirrorRay = new Raycaster(head, lensCenter.clone().sub(head).normalize())
    const mirrorHits = mirrorRay.intersectObjects(surfaces)
    assert.equal(mirrorHits[0].object.name, su7ProCabinParts.driverWindow)
    assert.equal(mirrorHits[1].object.name, left.frame.name)
    assert.ok(!cabin.ambientTrim)
    const camera = new PerspectiveCamera(su7Pro.inlineCabin.fov,16/9,.035,80)
    camera.position.copy(head)
    camera.lookAt(head.clone().add(new Vector3(1,Math.tan(su7Pro.inlineCabin.pitch),0)))
    camera.updateMatrixWorld()
    for(const p of [cabin.cluster.mesh.position,cabin.mapScreen.mesh.position,new Vector3(.2027,-.142,0),lensCenter])
    {
        const screen = p.clone().project(camera)
        assert.ok(Math.abs(screen.x)<1 && Math.abs(screen.y)<1)
    }

    cabin.update({ticker:{delta:1/60}},0,.5,10)
    assert.ok(cabin.wheelAngle>.1)
    assert.equal(cabin.kmh,36)
    assert.ok(cabin.mapScreen.mesh.visible && cabin.cluster.mesh.visible)
    // Both feeds draw independently, hiding the active car while rendering
    // and restoring the shared model when switching back to chase view.
    let renders = 0
    let currentTarget = null
    const game = {
        ticker:{elapsed:1}, quality:{level:1}, scene,
        physicalVehicle:{renderPose:{position:new Vector3(),quaternion:camera.quaternion.clone().identity()}},
        rendering:{renderer:{
            getRenderTarget:()=>currentTarget,
            setRenderTarget:target=>{currentTarget=target},
            render:()=>{assert.ok(currentTarget);assert.equal(chassis.visible,false);renders++}
        }}
    }
    cabin.mirrors.render(game)
    game.ticker.elapsed+=.025
    cabin.mirrors.render(game)
    assert.equal(renders,2)
    assert.equal(left.frame.geometry,left.housing)
    assert.equal(chassis.visible,true)
    cabin.active=false
    assert.equal(left.frame.geometry,left.bakedGeometry)
    assert.equal(left.mount.visible,false)
    assert.equal(cabin.wheelAngle,0)
    assert.equal(cabin.mapScreen.mesh.visible,false)
    cabin.dispose()
    assert.equal(wheel.parent,chassis)
})
