type Frame = (milliseconds: number) => void
type AnimationSource = {
    setAnimationLoop(frame: Frame | null): void | Promise<void>
}

interface Ticker {
    update: Frame
    events: {
        on(name: 'tick', callback: () => void, order: number): void
        off(name: 'tick', callback: () => void): void
    }
}

export const tickOrder = { physics: 3, map: 14, render: 998 } as const

/** Keep the original clock, time scaling, interpolation and ordered tick queue. */
export class GameLoop {
    private readonly ticker: Ticker
    private source?: AnimationSource

    constructor(ticker: Ticker) {
        this.ticker = ticker
    }

    async start(source: AnimationSource) {
        if (this.source) throw new Error('Animation loop already running')
        this.source = source
        try {
            await source.setAnimationLoop(time => {
                if (this.source === source) this.ticker.update(time)
            })
        } catch (error) {
            this.source = undefined
            throw error
        }
    }

    async stop() {
        const source = this.source
        this.source = undefined
        await source?.setAnimationLoop(null)
    }

    onTick(order: number, callback: () => void) {
        this.ticker.events.on('tick', callback, order)
        return () => this.ticker.events.off('tick', callback)
    }
}
