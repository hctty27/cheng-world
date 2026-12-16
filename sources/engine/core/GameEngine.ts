import { EventBus } from './EventBus.ts'
import type { GameContext, GameEvents } from './GameContext.ts'
import { GameLoop } from './GameLoop.ts'

function release(stack: Array<() => void>) {
    const errors: unknown[] = []
    while (stack.length) {
        try { stack.pop()!() } catch (error) { errors.push(error) }
    }
    if (errors.length) throw new AggregateError(errors, 'Module cleanup failed')
}

export class GameEngine {
    readonly loop: GameLoop
    private readonly events = new EventBus<GameEvents>()
    private readonly modules = new Map<string, () => void>()
    private disposed = false

    constructor(ticker: ConstructorParameters<typeof GameLoop>[0]) {
        this.loop = new GameLoop(ticker)
    }

    /** Mount synchronously after asynchronous resources have been loaded. */
    mount<T>(name: string, setup: (context: GameContext) => T): T {
        if (this.disposed) throw new Error('Engine disposed')
        if (this.modules.has(name)) throw new Error('Duplicate module ' + name)
        const stack: Array<() => void> = []
        let active = true
        this.modules.set(name, () => {
            active = false
            release(stack)
        })
        try {
            return setup({
                events: this.events,
                loop: this.loop,
                onDispose(cleanup) {
                    if (active) stack.push(cleanup)
                    else cleanup()
                }
            })
        } catch (error) {
            try { this.unmount(name) }
            catch (cleanup) { throw new AggregateError([error, cleanup], 'Module setup failed') }
            throw error
        }
    }

    unmount(name: string) {
        const cleanup = this.modules.get(name)
        this.modules.delete(name)
        cleanup?.()
    }

    async dispose() {
        if (this.disposed) return
        this.disposed = true
        try { await this.loop.stop() }
        finally { release([...this.modules.keys()].map(name => () => this.unmount(name))) }
    }
}
