import { Events } from './Events.js'
import { mobileDevice } from '../engine/core/Performance.ts'

export class Quality
{
    constructor(game)
    {
        this.game = game

        this.events = new Events()

        this.mobile = mobileDevice(navigator.userAgent, navigator.maxTouchPoints)
        this.level = this.mobile ? 1 : 0 // 0 = highest quality

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '⚙️ Quality',
                expanded: false,
            })

            this.game.debug.addButtons(
                debugPanel,
                {
                    low: () =>
                    {
                        this.changeLevel(1)
                    },
                    high: () =>
                    {
                        this.changeLevel(0)
                    },
                },
                'change'
            )
        }
    }

    changeLevel(level = 0)
    {
        // Same
        if(level === this.level)
            return
            
        this.level = level
        this.events.trigger('change', [ this.level ])
    }
}
