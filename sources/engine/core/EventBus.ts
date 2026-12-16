export class EventBus<Events extends object> {
    private listeners: { [K in keyof Events]?: Set<(value: Events[K]) => void> } = {}

    on<K extends keyof Events>(key: K, listener: (value: Events[K]) => void) {
        const group = this.listeners[key] ??= new Set<(value: Events[K]) => void>()
        group.add(listener)
        return () => { group.delete(listener) }
    }

    emit<K extends keyof Events>(key: K, value: Events[K]) {
        const group = this.listeners[key]
        if (group) for (const listener of [...group]) {
            if (group.has(listener)) listener(value)
        }
    }
}
