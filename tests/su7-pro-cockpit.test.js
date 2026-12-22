import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { rigSu7Pro } from '../sources/Game/Vehicles/rigSu7Pro.js'
import { Su7ProCockpit } from '../sources/Game/Vehicles/Su7ProCockpit.js'
import { proBadgeMaterialName, su7BadgeShiftRight, su7ProBadgeAt } from '../sources/Game/Vehicles/su7ProBadges.js'
import { Matrix4 } from 'three'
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
    const rimFile = await readFile(new URL('../static/vehicle/su7-pro-reference-rim.glb',import.meta.url))
    const { scene: referenceRim } = await new GLTFLoader().parseAsync(Uint8Array.from(rimFile).buffer,'')
    const rig = rigSu7Pro(scene,su7Pro.fit,referenceRim)
    const cylinder = rig.getObjectByName('wheelCylinder')
    assert.equal(cylinder.getObjectByName('su7AeroSilver')?.material.color.getHexString(),'e3e1d6')
    assert.ok(cylinder.getObjectByName('su7AeroPanel')?.isMesh)
    assert.ok(!cylinder.getObjectsByProperty('isMesh',true).some(mesh => /SM_Hub_L.*MAT_Tire_Hub_127/i.test(mesh.name)))
    for(const pattern of [/Wheel1A/,/SM_Brake_FL/,/SM_Disk_L/])
        assert.ok(cylinder.getObjectsByProperty('isMesh',true).some(mesh => pattern.test(mesh.name)))
    const chassis = rig.getObjectByName('chassis')
    const wheel = chassis.getObjectByName(su7ProCabinParts.wheel)
    const glass = chassis.getObjectByName(su7ProCabinParts.windshield)
    assert.equal(wheel.children.length, 2)
    assert.ok(glass)
    assert.ok(chassis.getObjectByName('SU7_Pro_Rear_Wing'))
    const countBadgeTriangles = (mesh, root) =>
    {
        mesh.updateWorldMatrix(true, false)
        const transform = new Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld)
        const { geometry } = mesh, index = geometry.index, position = geometry.attributes.position
        const counts = { beijing: 0, su7: 0, max: 0, other: 0 }
        for(let i = 0; i < index.count; i += 3)
        {
            const tags = [i,i+1,i+2].map(j =>
                su7ProBadgeAt(new Vector3().fromBufferAttribute(position,index.getX(j)).applyMatrix4(transform)))
            counts[tags[0] && tags.every(tag => tag === tags[0]) ? tags[0] : 'other']++
        }
        return counts
    }
    const oldDetails = scene.getObjectsByProperty('isMesh',true).find(mesh => /SM_RearKit.*_Base_062_.*Details_MAT/i.test(mesh.name))
    const retainedDetails = chassis.getObjectByName(oldDetails.name)
    const beijing = chassis.getObjectByName('su7ProBeijingRearBadge')
    const su7 = chassis.getObjectByName('su7ProSU7RearBadge')
    assert.equal(beijing.material.name,proBadgeMaterialName)
    assert.equal(su7.material,beijing.material)
    assert.equal(beijing.material.color.getHexString(),'161616')
    assert.equal(retainedDetails.material,oldDetails.material)
    assert.deepEqual(countBadgeTriangles(retainedDetails,chassis), { beijing:0,su7:0,max:0,other:retainedDetails.geometry.index.count/3 })
    assert.ok(countBadgeTriangles(beijing,chassis).beijing > 100)
    const rawVertices = oldDetails.geometry.attributes.position
    const transform = new Matrix4().copy(chassis.matrixWorld).invert().multiply(su7.matrixWorld)
    const trunk = chassis.getObjectsByProperty('isMesh', true)
        .find(mesh => /SM_RearKit.*_Base_057_.*MAT_CarPaint_SU7_Base1/i.test(mesh.name))
    assert.ok(trunk)
    const probe = new Mesh(trunk.geometry,new MeshBasicMaterial({side:DoubleSide}))
    probe.matrixWorld.copy(chassis.matrixWorld).invert().multiply(trunk.matrixWorld)
    const panelAt = p => new Raycaster(new Vector3(-2.2,p.y,p.z),new Vector3(1,0,0)).intersectObject(probe)[0]?.point.x
    const ids = new Set(su7.geometry.index.array)
    assert.ok(ids.size > 100)
    for(const index of ids)
    {
        const old = new Vector3().fromBufferAttribute(rawVertices,index).applyMatrix4(transform)
        const moved = new Vector3().fromBufferAttribute(su7.geometry.attributes.position,index).applyMatrix4(transform)
        assert.equal(su7ProBadgeAt(old),'su7')
        assert.ok(Math.abs(moved.z - old.z - su7BadgeShiftRight) < .00001, 'shift right by one letter')
        assert.ok(Math.abs(moved.y - old.y) < .00001, 'keep the same height')
        assert.ok(Math.abs((moved.x-panelAt(moved))-(old.x-panelAt(old))) < .00001, 'preserve the raised-letter offset')
    }
    probe.material.dispose()
    assert.ok(oldDetails.geometry.index.count - beijing.geometry.index.count - su7.geometry.index.count - retainedDetails.geometry.index.count > 100)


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
    const trim = cabin.ambientTrim
    assert.equal(trim?.name,'su7ProAmbientTrim')
    assert.equal(trim.parent,chassis)
    assert.equal(trim.visible,false)
    assert.equal(trim.material.depthTest,true)
    assert.equal(trim.material.depthWrite,false)
    const litPositions = trim.geometry.getAttribute('position')
    const colors = trim.geometry.getAttribute('color')
    assert.equal(litPositions.count, colors.count)
    const areas = { driver: 0, passenger: 0, console: 0 }
    let consoleRearLip = false
    for(let i = 0; i < litPositions.count; i++)
    {
        if(colors.getW(i) === 0) continue
        const x = litPositions.getX(i), y = litPositions.getY(i), z = litPositions.getZ(i)
        assert.ok(x > .11 && x < .44,'only the front cabin trim can glow')
        if(Math.abs(z) < .10)
        {
            assert.ok(y > -.539 && y < -.493,'console light stays below the display')
            consoleRearLip ||= x < .15 && Math.abs(z) < .035
            areas.console++
        }
        else
        {
            assert.ok(Math.abs(z) > .47 && Math.abs(z) < .555 && y > -.45 && y < -.326,
                'no emissive line across the dashboard face')
            areas[z < 0 ? 'driver' : 'passenger']++
        }
    }
    assert.ok(areas.driver > 40 && areas.passenger > 40 && areas.console > 60)
    assert.ok(consoleRearLip,'the light wraps around the rear edge of the console panel')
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
    const updateTrim = progress => cabin.update({ticker:{delta:1/60},dayCycles:{progress}},0,.5,10)
    updateTrim(.1)
    assert.equal(trim.visible,false)
    updateTrim(.2875)
    assert.ok(trim.visible && trim.material.opacity > 0 && trim.material.opacity < .68)
    updateTrim(.5)
    assert.equal(trim.material.opacity,.68)
    updateTrim(.6625)
    assert.ok(trim.visible && trim.material.opacity > 0 && trim.material.opacity < .68)
    updateTrim(.9)
    assert.equal(trim.visible,false)
    updateTrim(.5)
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
    assert.equal(trim.visible,false)
    let disposed = 0
    trim.geometry.addEventListener('dispose',() => disposed++)
    trim.material.addEventListener('dispose',() => disposed++)
    cabin.dispose()
    assert.equal(trim.parent,null)
    assert.equal(disposed,2)
    assert.equal(wheel.parent,chassis)
})
