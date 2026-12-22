<script setup lang="ts">
import { computed } from 'vue'
import { usePanel } from './store.ts'
import { translate } from '../Game/I18n.js'
import { vehicles } from '../data/vehicles.js'
import { drivingViewModes } from '../data/drivingViewModes.js'

defineProps<{ commands: {
    open(name: string): void
    language(value: string): void
    view(value: string): void
    headlights(value: string): void
    mute(): void
    quality(): void
    respawn(): void
    reset(): void
    browse(index: number): void
    apply(): void
} }>()
const ui = usePanel()
const garageCredit = computed(() => vehicles[ui.garage.index]?.credit)
const cameraModes = computed(() => {
    const active = vehicles.find(vehicle => vehicle.id === ui.garage.current)
    return drivingViewModes(!active || Boolean(active.inlineCabin))
})
const t = (key: string) => translate(ui.language, key)
const nav = [
    ['home','home.title','home'],
    ['options','settings.title','gear'],
    ['controls','point.controls','controls/gamepad'],
    ['achievements','map.achievements','medal'],
    ['circuit','map.circuit','wheel'],
    ['whispers','whispers.title','whispers/whisper-fill'],
    ['behindTheScene','map.behindTheScene','question']
] as const
const value = (event: Event) => (event.target as HTMLSelectElement).value
const pad = (n: number) => String(n).padStart(2, '0')
</script>

<template>
    <Teleport to=".js-menu .js-navigation">
        <button v-for="[name, label, icon] in nav" :key="name" class="js-navigation-item item"
            :data-name="name" :aria-label="t(label)" :aria-current="ui.page === name ? 'page' : undefined"
            :class="{ 'is-active': ui.page === name }" @click.prevent="commands.open(name)">
            <div class="button-inner"><div class="icon-container">
                <img :src="'ui/' + icon + '.svg'" alt="" loading="lazy">
            </div></div>
        </button>
    </Teleport>
    <Teleport to="#settings-rows">
        <tr>
            <td><label for="language">{{ t('settings.language') }}</label></td>
            <td><select id="language" class="js-language button is-small" :value="ui.language" @change="commands.language(value($event))">
                <option lang="zh-CN" value="zh-CN">简体中文</option>
                <option lang="zh-TW" value="zh-TW">繁體中文</option>
                <option lang="en" value="en">English</option>
            </select></td>
        </tr>
        <tr>
            <td><label for="driving-view">{{ t('view.label') }}</label></td>
            <td><select id="driving-view" class="js-driving-view button is-small" :disabled="!ui.ready"
                :value="ui.view" @change="commands.view(value($event))">
                <option v-for="mode in cameraModes" :key="mode" :value="mode">{{ t('view.' + mode) }}</option>
            </select></td>
        </tr>
        <tr v-if="ui.headlightsAvailable">
            <td><label for="headlights-mode">{{ t('headlights.label') }}</label></td>
            <td><select id="headlights-mode" class="button is-small" :disabled="!ui.ready"
                :value="String(ui.headlightsMode)" @change="commands.headlights(value($event))">
                <option value="0">{{ t('headlights.off') }}</option>
                <option value="1">{{ t('headlights.low') }}</option>
                <option value="2">{{ t('headlights.high') }}</option>
            </select></td>
        </tr>
        <tr>
            <td>{{ t('settings.sound') }}</td>
            <td><button class="js-audio-toggle audio-toggle button is-small has-tooltip" :aria-label="t('settings.toggle')"
                :aria-pressed="!ui.muted" @click="commands.mute()">
                <div class="tooltip">{{ t('settings.toggle') }}</div>
                <img class="icon icon-audio audio-on" :src="'ui/audio/audioOn.svg'" alt="" loading="lazy">
                <img class="icon icon-audio audio-off" :src="'ui/audio/audioOff.svg'" alt="" loading="lazy">
            </button></td>
        </tr>
        <tr>
            <td>{{ t('settings.quality') }}</td>
            <td><button class="js-quality-toggle quality-toggle button is-small has-tooltip" @click="commands.quality()">
                <div class="tooltip">{{ t('settings.effects') }}</div>
                <span>{{ t(ui.quality === 0 ? 'settings.high' : 'settings.low') }}</span>
            </button></td>
        </tr>
        <tr>
            <td>{{ t('settings.stuck') }}</td>
            <td><button class="js-respawn button is-small has-tooltip" :disabled="!ui.ready" @click="commands.respawn()">
                <div class="tooltip">{{ t('settings.nearest') }}</div>{{ t('settings.respawn').replace('{0}', '') }}
            </button></td>
        </tr>
        <tr>
            <td>{{ t('settings.reset') }}</td>
            <td><button class="js-reset button is-small has-tooltip" :disabled="!ui.ready" @click="commands.reset()">
                <div class="tooltip">{{ t('settings.restore') }}</div>{{ t('settings.resetAction').replace('{0}', '') }}
            </button></td>
        </tr>
        <tr>
            <td>{{ t('settings.renderer') }}</td>
            <td><button class="js-renderer button is-small is-disabled has-tooltip" :class="ui.renderer === 'WebGPU' ? 'is-success' : 'is-danger'">
                <div class="js-tooltip tooltip">{{ t(ui.renderer === 'WebGPU' ? 'settings.performance' : 'settings.compatibility') }}</div>
                <span>{{ ui.renderer }}</span>
            </button></td>
        </tr>
        <tr>
            <td>{{ t('settings.server') }}</td>
            <td><button class="js-server button is-small is-disabled has-tooltip" :class="ui.online ? 'is-success' : 'is-danger'">
                <div class="js-tooltip tooltip">{{ t(ui.online ? 'settings.multiplayer' : 'settings.wait') }}</div>
                <span>{{ t(ui.online ? 'settings.online' : 'settings.offline') }}</span>
            </button></td>
        </tr>
    </Teleport>
    <Teleport to=".js-menu .garage-inner">
        <div v-if="vehicles.length > 1" class="garage-heading">
            <button class="garage-prev" :disabled="ui.garage.action === 'garage.switching'" :aria-label="t('garage.prev')" @click="commands.browse(ui.garage.index - 1)">‹</button>
            <span class="garage-index">{{ pad(ui.garage.index + 1) }} / {{ pad(vehicles.length) }}</span>
            <button class="garage-next" :disabled="ui.garage.action === 'garage.switching'" :aria-label="t('garage.next')" @click="commands.browse(ui.garage.index + 1)">›</button>
        </div>
        <div class="garage-list">
            <button v-for="(vehicle,index) in vehicles" :key="vehicle.id" class="garage-choice"
                :class="{ driving: ui.garage.current === vehicle.id }" :disabled="ui.garage.action === 'garage.switching'" :aria-pressed="index === ui.garage.index"
                @click="commands.browse(index)">
                <span>{{ t(vehicle.name) }}</span><small>{{ t(vehicle.detail) }}</small>
            </button>
        </div>
        <button class="garage-use button" aria-live="polite" :disabled="!ui.ready || ['garage.current','garage.loading','garage.switching'].includes(ui.garage.action)"
            @click="commands.apply()">{{ t(ui.garage.action) }}</button>
        <div class="garage-status" role="status">{{ ui.garage.message ? t(ui.garage.message) : '' }}</div>
        <small v-if="garageCredit" class="garage-credit">
            <a :href="garageCredit.source" target="_blank" rel="noopener noreferrer">{{ garageCredit.title }} · {{ garageCredit.author }}</a> ·
            <a :href="garageCredit.licenseUrl" target="_blank" rel="noopener noreferrer">{{ garageCredit.license }}</a> ·
            <a :href="'./vehicle/' + garageCredit.notes" target="_blank" rel="noopener noreferrer">{{ t('garage.changes') }}</a>
        </small>
    </Teleport>
</template>
