import assert from 'node:assert/strict'
import test from 'node:test'
import { DrivingView } from '../sources/Game/Vehicles/DrivingView.js'

test('Driver mirror dispatch renders only the selected vehicle, outside seat transitions', () =>
{
    const invoked = []
    const instance = {
        mode: 'driver',
        game: { vehicles: { current: { inlineCabin: { profile: 'yu7' } } } },
        ultraCockpit: { mirrors: { render: () => invoked.push('ultra') } },
        yu7Cockpit: { mirrors: { render: () => invoked.push('yu7') } }
    }
    const render = () => DrivingView.prototype.renderMirrors.call(instance)
    render()
    instance.game.vehicles.current.inlineCabin.profile = 'ultra'
    render()
    instance.mode = 'chase'
    render()
    instance.mode = 'driver'
    instance.entry = {}
    render()
    instance.entry = undefined
    instance.game.vehicles.current.inlineCabin.profile = 'unsupported'
    render()
    assert.deepEqual(invoked, [ 'yu7', 'ultra' ])
})

test('YU7 cockpit hides in chase and restores its original parts when the vehicle is replaced', () =>
{
    const seen = []
    const chassis = {}
    const steering = {
        reset: () => seen.push('steering.reset'),
        dispose: () => seen.push('steering.dispose')
    }
    const component = kind => ({
        set active(value) { seen.push(kind + '.' + value) },
        dispose: () => seen.push(kind + '.dispose')
    })
    const ambient = { hide: () => seen.push('ambient.hide'), dispose: () => seen.push('ambient.dispose') }
    const instance = { yu7Cockpit: { chassis, steering, displays: component('displays'), mirrors: component('mirrors'), ambient } }
    const update = car => DrivingView.prototype.updateYu7Cockpit.call(instance, car, false)
    update({ parts: { chassis } })
    assert.equal(instance.yu7Cockpit.chassis, chassis)
    update({ parts: { chassis: {} } })
    assert.equal(instance.yu7Cockpit, null)
    assert.deepEqual(seen, [
        'steering.reset', 'displays.false', 'mirrors.false', 'ambient.hide',
        'steering.dispose', 'displays.dispose', 'mirrors.dispose', 'ambient.dispose'
    ])
})
