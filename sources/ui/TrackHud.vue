<script setup lang="ts">
import { useTelemetry } from './store.ts'
import { translate } from '../Game/I18n.js'

const props = defineProps<{ language: string, points: string[] }>()
const emit = defineEmits<{
    reset: []
    select: [index: number]
    press: [key: string, down: boolean]
}>()
const hud = useTelemetry()
const t = (key: string) => translate(props.language, 'track.' + key)
const controls = ['KeyA','KeyD','KeyS','Space','KeyW']
const labels = ['←','→',t('reverse'),t('brake'),t('forward')]
function down(event: PointerEvent, key: string) {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    emit('press', key, true)
}
</script>

<template>
    <header>
        <canvas id="route" width="324" height="246"></canvas>
        <div><small>CHENG WORLD / 05</small><strong>{{ t('title') }}</strong>
            <small id="metrics">{{ hud.length }} m · {{ hud.chunks }} {{ t('chunks') }}</small>
        </div>
    </header>
    <nav class="actions" :aria-label="t('route')">
        <button v-for="(point,i) in points" :key="point" :aria-pressed="hud.checkpoint === i"
            @click="emit('select', i)">{{ t(point) }}</button>
    </nav>
    <footer>
        <span id="speed" :aria-label="t('speed')">{{ hud.speed }}</span><small>km/h</small>
        <span id="height">{{ t('surface') }} {{ hud.height.toFixed(1) }} m</span>
        <span id="keys">{{ t('keys') }}</span>
        <button id="reset" @click="emit('reset')">{{ t('reset') }}</button>
    </footer>
    <div id="touch">
        <button v-for="(key,i) in controls" :key="key" :data-key="key"
            :style="i === 2 ? { marginLeft: 'auto' } : undefined"
            @pointerdown="down($event,key)" @lostpointercapture="emit('press',key,false)"
            @pointercancel="emit('press',key,false)">{{ labels[i] }}</button>
    </div>
</template>
