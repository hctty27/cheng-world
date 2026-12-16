import type { EventBus } from './EventBus.ts'
import type { GameLoop } from './GameLoop.ts'

export type GameEvents = {
    teleport: string
}

export interface GameContext {
    readonly loop: GameLoop
    readonly events: EventBus<GameEvents>
    /** Register cleanup immediately, including during lazy initialization. */
    readonly onDispose: (cleanup: () => void) => void
}
