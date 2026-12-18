import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GameEngine } from '../sources/engine/core/GameEngine.ts'
import { tickOrder } from '../sources/engine/core/GameLoop.ts'
import { Events } from '../sources/Game/Events.js'
import { Map as MapPanel } from '../sources/Game/Map.js'
import { su7, su7Ultra, classic, retro } from '../sources/data/vehicles.js'

test('one animation source drives the legacy ordered ticker and stops before cleanup', async () => {
    const calls = []
    const events = new Events()
    const engine = new GameEngine({ events, update(time) {
        calls.push(time)
        events.trigger('tick')
    } })
    let frame
    const renderer = { setAnimationLoop(fn) { frame = fn } }
    await engine.loop.start(renderer)
    await assert.rejects(engine.loop.start(renderer), /already running/)
    for (const name of ['render', 'map', 'physics']) {
        engine.mount(name, ({ loop, onDispose }) => {
            onDispose(loop.onTick(tickOrder[name], () => calls.push(name)))
            onDispose(() => calls.push(frame === null ? '-' + name : 'running'))
        })
    }
    events.on('tick', () => calls.push('legacy'), 10)
    const oldFrame = frame
    frame(123.5)
    assert.deepEqual(calls, [123.5, 'physics', 'legacy', 'map', 'render'])
    calls.length = 0
    await engine.dispose()
    await engine.dispose()
    oldFrame(130)
    events.trigger('tick')
    assert.deepEqual(calls, ['-physics', '-map', '-render', 'legacy'])
    assert.throws(() => engine.mount('map', () => {}), /disposed/)
})

test('setup rollback releases subscriptions, allows retry and rejects duplicate modules', () => {
    const engine = new GameEngine({})
    const calls = []
    assert.throws(() => engine.mount('map', ({ events, onDispose }) => {
        onDispose(events.on('teleport', name => calls.push(name)))
        throw new Error('missing map')
    }), /missing map/)
    const bus = engine.mount('map', ctx => ctx.events)
    bus.emit('teleport', 'landing')
    assert.deepEqual(calls, [])
    assert.throws(() => engine.mount('map', () => {}), /Duplicate/)
})

test('one broken cleanup does not prevent other resources from being released', async () => {
    const engine = new GameEngine({})
    const calls = []
    engine.mount('a', ctx => ctx.onDispose(() => calls.push('a')))
    engine.mount('b', ctx => {
        ctx.onDispose(() => calls.push('b'))
        ctx.onDispose(() => { throw new Error('failed') })
    })
    await assert.rejects(engine.dispose(), AggregateError)
    assert.deepEqual(calls, ['b', 'a'])
})

test('map panel remount removes old pins, input bindings, teleport callbacks and tracks active vehicle', async t => {
    const pins = new Set()
    class Element extends EventTarget {
        style = {
            setProperty(name, value) { this[name] = value },
            removeProperty(name) { delete this[name] }
        }
        ownerDocument = { baseURI: 'https://preview.example/game/' }
        dataset = {}
        classList = { add() {}, remove() {} }
        querySelector() { return this }
        append(pin) { pins.add(pin) }
        remove() { pins.delete(this) }
    }
    globalThis.document = { createElement: () => new Element() }
    t.after(() => { delete globalThis.document })
    const modal = { isOpen: false, events: new Events(), element: new Element() }
    let opens = 0
    const game = {
        terrain: { size: 192 }, domElement: new Element(),
        vehicles: { current: su7 },
        player: { position: { x: 10, z: -20 } },
        physicalVehicle: { yRotation: 0.5 },
        modals: {
            items: new Map([['map', modal]]),
            open() { opens++; modal.isOpen = true },
            close() { modal.isOpen = false }
        },
        inputs: { actions: new Map(), events: new Events(), addActions([a]) { this.actions.set(a.name, a) } },
        respawns: { getByName: () => ({ position: { x: 0, z: 0 } }) },
        i18n: { render() {} }, dayCycles: { intervalEvents: new Map([['night', {}]]) }
    }
    const tickerEvents = new Events()
    const engine = new GameEngine({ events: tickerEvents })
    const destinations = []
    engine.mount('player', ctx => ctx.onDispose(ctx.events.on('teleport', id => destinations.push(id))))
    for (let i = 1; i <= 2; i++) {
        game.vehicles.current = su7
        engine.mount('map', ctx => new MapPanel(game, ctx))
        modal.isOpen = true
        modal.events.trigger('open')
        assert.equal(modal.element.dataset.vehicle, 'xiaomi-su7-pro-2024')
        assert.equal(modal.element.style.left, '55.2%')
        assert.equal(modal.element.style.top, '39.6%')
        assert.equal(modal.element.style.transform, 'rotate(-0.5rad)')
        assert.equal(modal.element.style['--vehicle-map-icon'], 'url("https://preview.example/game/ui/map/player-su7.webp")')
        for(const [ vehicle, icon ] of [
            [ su7Ultra, 'player-su7-ultra.svg' ],
            [ classic, 'player.webp' ],
            [ retro, 'player-retro.webp' ]
        ])
        {
            game.vehicles.current = vehicle
            tickerEvents.trigger('tick')
            assert.equal(modal.element.dataset.vehicle, vehicle.id)
            assert.equal(modal.element.style['--vehicle-map-icon'], `url("https://preview.example/game/ui/map/${icon}")`)
            assert.equal(modal.element.style.transform, 'rotate(-0.5rad)')
        }
        modal.events.trigger('open')
        const pin = [...pins][0]
        pin.dispatchEvent(new Event('click'))
        modal.isOpen = false
        game.inputs.events.trigger('map', [{ active: true }])
        engine.unmount('map')
        pin.dispatchEvent(new Event('click'))
        game.inputs.events.trigger('map', [{ active: true }])
        game.domElement.dispatchEvent(new Event('click'))
        assert.equal(game.inputs.actions.size, 0)
        assert.equal(pins.size, 0)
        assert.equal(destinations.length, i)
        assert.equal(opens, i)
    }
    await engine.dispose()
})
