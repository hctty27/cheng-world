import * as T from 'three/webgpu'
import { su7 } from '../../data/vehicles.js'
import { VehicleManager } from '../../Game/Vehicles/VehicleManager.js'
import { Cockpit } from '../../Game/Vehicles/Cockpit.js'

const local = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -Math.PI / 2)

export async function buildCar(game) {
    const manager = new VehicleManager(game, false)
    const [model, { cabin }] = await Promise.all([
        manager.load(su7),
        game.resourcesLoader.load([['cabin', 'vehicle/su7-cockpit.glb?cb=1', 'gltf']])
    ])
    const cockpit = new Cockpit(cabin.scene, game)
    cockpit.visible = false
    const chassis = model.getObjectByName('chassis')
    const wheel = model.getObjectByName('wheelContainer')
    const parts = ['blinkerLeft', 'blinkerRight', 'stopLights', 'backLights']
    for (const name of parts) chassis.getObjectByName(name).visible = false
    const wheels = Array.from({ length: 4 }, () => {
        const obj = wheel.clone()
        const tire = obj.getObjectByName('wheelCylinder')
        tire.position.set(0, 0, 0)
        chassis.add(obj)
        return { obj, tire }
    })
    chassis.traverse((m) => {
        if (m.isMesh) m.material.metalness = Math.min(0.32, m.material.metalness ?? 0)
    })
    game.visualVehicle = { parts: { chassis } }
    const shade = new T.Mesh(
        new T.CircleGeometry(1, 24),
        new T.MeshBasicMaterial({
            color: 0x161f2a,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
            side: T.DoubleSide
        })
    )
    shade.geometry.rotateX(-Math.PI / 2)
    shade.scale.set(1.95, 1, 0.94)
    game.scene.add(chassis, shade, cockpit.root)
    const car = game.physicalVehicle
    const axis = new T.Vector3(),
        orientation = new T.Quaternion(),
        aim = new T.Vector3()
    const pitch = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.09)
    let yaw, lastMode
    return {
        reset() {
            yaw = undefined
        },
        update(camera, mode) {
            const { position, forward, quaternion } = car.renderPose
            chassis.position.copy(position)
            chassis.quaternion.copy(quaternion)
            const travel = car.wheels.items.reduce((t, w) => t + (w.suspensionLength ?? 0.74), 0) / 4
            const offset = car.wheels.inContactCount === 4 ? T.MathUtils.clamp(0.74 - travel, -0.16, 0.16) : 0
            chassis.translateY(offset)
            const steer = game.player.steering * car.steeringAmplitude
            wheels.forEach(({ obj, tire }, i) => {
                const w = car.wheels.items[i],
                    side = i % 2 ? -1 : 1
                obj.position.set(
                    w.basePosition.x,
                    w.basePosition.y - (w.suspensionLength ?? 0.74) - offset,
                    w.basePosition.z
                )
                obj.rotation.y = (i % 2 ? 0 : Math.PI) + (i < 2 ? steer : 0)
                tire.rotation.z += (side * car.forwardSpeed * game.ticker.deltaScaled) / su7.fit.radius
            })
            chassis.getObjectByName('stopLights').visible = !!game.player.braking
            chassis.getObjectByName('backLights').visible = car.forwardSpeed < -0.2
            shade.position.copy(position)
            shade.position.y = game.environment.groundHeight(position) + 0.055
            shade.quaternion.copy(quaternion)
            const driver = mode === 'driver'
            chassis.visible = shade.visible = !driver
            cockpit.visible = driver
            const heading = Math.atan2(-forward.x, -forward.z)
            if (driver) {
                orientation.copy(quaternion).multiply(local)
                camera.position.set(-0.26, -0.18, 0).applyQuaternion(orientation).add(position)
                camera.quaternion.copy(orientation).multiply(pitch)
                cockpit.update(game, camera, heading, steer, car.xzSpeed, 0, car.forwardSpeed < -0.2, orientation)
                cockpit.rearViewMirror.render(game, { cockpit, orientation })
            } else if (mode === 'chase') {
                if (lastMode !== mode || yaw === undefined) yaw = heading
                const delta = heading - yaw
                yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-10 * game.ticker.delta))
                axis.set(-Math.sin(yaw), 0, -Math.cos(yaw))
                camera.position.copy(position).addScaledVector(axis, camera.aspect < 1 ? -7 : -5.9)
                camera.position.y += 2.32 - forward.y * 4
                aim.copy(position).addScaledVector(axis, 5)
                aim.y -= 1.14 - forward.y * 3
                camera.lookAt(aim)
            }
            lastMode = mode
        },
        dispose() {
            cockpit.inset.remove()
            cockpit.rearViewMirror.display.target.dispose()
        }
    }
}
