import { uniform } from 'three/tsl'

export class Water
{
    get surfaceElevation() { return this.settings.surfaceElevation }
    get depthElevation() { return this.settings.depthElevation }

    constructor(game, water)
    {
        this.game = game

        this.settings = water

        this.surfaceElevationUniform = uniform(this.surfaceElevation)
        this.surfaceThicknessUniform = uniform(0.013)

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '💧 Water',
                expanded: false,
            })
            debugPanel.addBinding(this.surfaceElevationUniform, 'value', { label: 'surfaceElevation', min: -1, max: 0, step: 0.001 })
            debugPanel.addBinding(this.surfaceThicknessUniform, 'value', { label: 'amplitude', min: 0, max: 0.5, step: 0.001 })
        }
    }
}