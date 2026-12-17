import type { MapManifest } from '../../world/map/MapManager.ts'

export const classicManifest = {
    id: 'classic',
    bounds: { centerX: 0, centerZ: 0, width: 576, depth: 192 },
    terrainSize: 192,
    subdivisions: 128,
    defaultSpawn: 'landing',
    spawnHeight: 4,
    minimap: { day: 'ui/map/map-day.webp', night: 'ui/map/map-night.webp' },
    locations: [
        { respawnName: 'town', offset: { x: 0, y: 0 } },
        { respawnName: 'lake', offset: { x: 0, y: 0 } },
        { respawnName: 'post', offset: { x: 0, y: 0 } },
        { respawnName: 'camp', offset: { x: 0, y: 0 } },
        { respawnName: 'ridge', offset: { x: 0, y: 0 } },
        { respawnName: 'grove', offset: { x: 0, y: 0 } },
        { respawnName: 'achievements', offset: { x: 0, y: -0.01 } },
        { respawnName: 'altar', offset: { x: 0, y: -0.05 } },
        { respawnName: 'behindTheScene', offset: { x: 0.005, y: 0 } },
        { respawnName: 'bowling', offset: { x: -0.042, y: 0.03 } },
        { respawnName: 'westBridge', offset: { x: 0, y: 0 } },
        { respawnName: 'career', offset: { x: 0, y: -0.06 } },
        { respawnName: 'circuit', offset: { x: -0.042, y: -0.05 } },
        { respawnName: 'cookie', offset: { x: -0.011, y: -0.01 } },
        { respawnName: 'lab', offset: { x: -0.016, y: 0 } },
        { respawnName: 'landing', offset: { x: 0.011, y: 0 } },
        { respawnName: 'projects', offset: { x: 0, y: -0.02 } },
        { respawnName: 'social', offset: { x: -0.005, y: -0.04 } },
        { respawnName: 'timeMachine', offset: { x: 0, y: 0 } },
    ]
} as const satisfies MapManifest & { subdivisions: number, terrainSize: number }
