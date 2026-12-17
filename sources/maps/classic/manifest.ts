import type { MapManifest } from '../../world/map/MapManager.ts'

export const classicManifest = {
    id: 'classic',
    bounds: { centerX: -56, centerZ: 0, width: 304, depth: 192 },
    terrainSize: 192,
    subdivisions: 128,
    defaultSpawn: 'landing',
    spawnHeight: 4,
    minimap: { day: 'ui/map/map-day.webp', night: 'ui/map/map-night.webp' },
    locations: [
        { respawnName: 'ridge', offset: { x: 0, y: 0 } },
        { respawnName: 'grove', offset: { x: 0, y: 0 } },
        { respawnName: 'achievements', offset: { x: 0, y: -0.01 } },
        { respawnName: 'altar', offset: { x: 0, y: -0.05 } },
        { respawnName: 'behindTheScene', offset: { x: 0.01, y: 0 } },
        { respawnName: 'bowling', offset: { x: -0.08, y: 0.03 } },
        { respawnName: 'westBridge', offset: { x: 0, y: 0 } },
        { respawnName: 'career', offset: { x: 0, y: -0.06 } },
        { respawnName: 'circuit', offset: { x: -0.08, y: -0.05 } },
        { respawnName: 'cookie', offset: { x: -0.02, y: -0.01 } },
        { respawnName: 'lab', offset: { x: -0.03, y: 0 } },
        { respawnName: 'landing', offset: { x: 0.02, y: 0 } },
        { respawnName: 'projects', offset: { x: 0, y: -0.02 } },
        { respawnName: 'social', offset: { x: -0.01, y: -0.04 } },
        { respawnName: 'timeMachine', offset: { x: 0, y: 0 } },
    ]
} as const satisfies MapManifest & { subdivisions: number, terrainSize: number }
