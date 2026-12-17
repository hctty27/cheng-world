import { Mesh } from 'three/webgpu'
import { attribute } from 'three/tsl'
import { MeshDefaultMaterial } from '../../Game/Materials/MeshDefaultMaterial.js'
import { buildPier } from './pier.js'
import { classicEnvironment } from './environment.ts'
import { World } from '../../Game/World/World.js'
import { Terrain } from '../../Game/Terrain.js'
import { classicSpawns } from './spawns.js'
import { classicManifest } from './manifest.ts'
import { classicResources } from './resources.js'

export const classic = {
    manifest: classicManifest,
    resources: classicResources,

    createEnvironment(game)
    {
        return classicEnvironment(() => game.world?.waterSurface)
    },

    createRespawns(resources, defaultName)
    {
        return classicSpawns(resources.respawnsReferencesModel.scene.children, defaultName)
    },

    createWorld(game)
    {
        return new World(game)
    },

    createTerrain(game)
    {
        return new Terrain(game, classicManifest.bounds.width, classicManifest.subdivisions)
    },

    mount(world)
    {
        world.step(1)
        const { geometry, colliders } = buildPier()
        const mesh = new Mesh(geometry, new MeshDefaultMaterial({ colorNode: attribute('pierTint', 'vec3') }))
        mesh.castShadow = mesh.receiveShadow = true
        mesh.name = 'South Pier'
        world.game.scene.add(mesh)
        world.game.physics.getPhysical({ type: 'fixed', friction: 0.2, colliders })
    },

    reset(world)
    {
        // Explosive crates
        if(world.explosiveCrates)
            world.explosiveCrates.reset()

        // Bowling
        if(world.areas.bowling)
            world.areas.bowling.restart()

        // Cookie
        if(world.areas.cookie)
            world.areas.cookie.cookies.instancedGroup.needsUpdate = true

        // Toilet
        if(world.areas.toilet)
            world.areas.toilet.cabin.down = false

        // Social
        if(world.areas.social)
        {
            world.areas.social.statue.down = false
            world.areas.social.fans.instancedGroup.needsUpdate = true
        }

        // Benches
        if(world.benches)
            world.benches.instancedGroup.needsUpdate = true

        // Fences
        if(world.fences)
            world.fences.instancedGroup.needsUpdate = true

        // Bricks
        if(world.bricks)
            world.bricks.instancedGroup.needsUpdate = true

        // Lanterns
        if(world.lanterns)
            world.lanterns.instancedGroup.needsUpdate = true
    }
}
