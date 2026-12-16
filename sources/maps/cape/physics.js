import { districtMesh } from './town.ts'
import { rails } from './layout.ts'

export function bindRoad(game, road) {
    const { RAPIER, physics } = game
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    for (const mesh of [
        road,
        ...rails(road),
        districtMesh(),
        ...road.routes.flatMap((route) => [route, route.wall])
    ]) {
        const collider = RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices)
            .setCollisionGroups(physics.categories.floor)
            .setFriction(0.18)
            .setRestitution(0)
        physics.world.createCollider(collider, body)
    }
    return () => physics.world.removeRigidBody(body)
}
