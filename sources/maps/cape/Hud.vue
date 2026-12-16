<script setup>
import { places } from './layout.ts'
import { computed } from 'vue'
const props = defineProps(['state', 'actions'])
const options = computed(() => props.state.departures[props.state.selected])
const departure = computed(() => options.value[props.state.departure])
</script>

<template>
    <template v-if="state.overview">
        <svg
            v-if="state.paths[departure.id]"
            aria-hidden="true"
            width="100%"
            height="100%"
            style="position: absolute; inset: 0"
            fill="none"
            stroke-linejoin="round"
            stroke-linecap="round"
        >
            <polyline :points="state.paths[departure.id]" stroke="#193c46" stroke-width="8" />
            <polyline :points="state.paths[departure.id]" stroke="#ffce62" stroke-width="5" />
            <polyline
                :points="state.paths[departure.id]"
                stroke="#fff7db"
                stroke-width="2.4"
                stroke-dasharray="4 8"
            />
        </svg>
        <header>
            <div class="brand">CHENG WORLD　/　01</div>
            <h1>岬湾<span>·</span></h1>
            <b>CAPE BAY</b>
        </header>
        <div class="north">↑<small>N</small></div>
        <button
            v-for="(p, i) in places"
            :key="p.id"
            class="pin"
            :class="{ chosen: state.selected === i }"
            :aria-pressed="state.selected === i"
            :style="state.pins[i]"
            @click="actions.select(i)"
        >
            <i>0{{ i + 1 }}</i
            ><span>{{ p.name }}</span>
        </button>
        <section>
            <div class="departures">
                <button
                    v-for="(option, i) in options"
                    :key="option.label"
                    :aria-pressed="state.departure === i"
                    @click="actions.depart(i)"
                >
                    {{ option.label }}
                </button>
            </div>
            <div class="trip">
                <div class="brand">
                    {{ departure.length ? '探索支线' : '环岛公路' }}　/　{{ departure.length ?? state.length }} M
                </div>
                <strong>{{ departure.name }}</strong>
                <p>{{ departure.note }}</p>
            </div>
            <div class="buttons">
                <button class="secondary" @click="actions.view">
                    {{ state.driver ? '第一人称' : '第三人称' }} ⇄
                </button>
                <button class="start" @click="actions.start">从这里出发　↗</button>
            </div>
        </section>
    </template>
    <template v-else>
        <nav>
            <button @click="actions.map">← 全岛地图</button>
            <button @click="actions.view">{{ state.driver ? '第一人称' : '第三人称' }} ⇄</button>
            <button @click="actions.reset">复位</button>
        </nav>
        <div class="parked" v-if="state.parked">P　已停稳 · {{ state.parked }}</div>
        <aside>
            <strong>{{ state.speed }}</strong> km/h　·　{{ state.area }}
        </aside>
        <div class="guide">WASD / 方向键　驾驶　　空格　刹车　　C　视角　　R　复位　　M　地图</div>
        <div class="touch">
            <button
                v-for="[key, label] in [
                    ['KeyA', '←'],
                    ['KeyD', '→'],
                    ['Space', '刹车'],
                    ['KeyS', '↓'],
                    ['KeyW', '↑']
                ]"
                :key="key"
                @pointerdown.prevent="actions.hold(key, $event)"
                @lostpointercapture="actions.release(key)"
            >
                {{ label }}
            </button>
        </div>
    </template>
    <canvas id="route" v-show="!state.overview" width="418" height="296"></canvas>
</template>

<style>
* {
    box-sizing: border-box;
}
body {
    margin: 0;
    background: #116d83;
    overflow: hidden;
    user-select: none;
    touch-action: none;
    font:
        14px/1.4 system-ui,
        'PingFang SC',
        'Microsoft YaHei',
        sans-serif;
    color: #133643;
}
#ocean,
#hud,
#status {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
}
#hud {
    pointer-events: none;
}
#status {
    display: grid;
    place-items: center;
    color: white;
    background: #11596b;
    letter-spacing: 4px;
}
#status[hidden],
.cockpit-map {
    display: none;
}
button {
    pointer-events: auto;
    cursor: pointer;
    border: 0;
    font: inherit;
    color: inherit;
    background: #fff9ea;
    border-radius: 40px;
    padding: 12px 18px;
    font-weight: 700;
    box-shadow: 0 3px 13px #053b5026;
    touch-action: none;
}
button:hover {
    filter: brightness(0.94);
}
button:active {
    transform: scale(0.97);
}
header,
.north,
.pin,
section,
nav,
aside,
.guide,
#route,
.touch {
    position: absolute;
}
header {
    left: 4%;
    top: 5%;
    color: #fff8df;
    text-shadow: 0 3px 15px #17475c88;
}
.brand {
    font:
        700 11px/1.2 Arial,
        sans-serif;
    letter-spacing: 2px;
}
h1 {
    font-size: clamp(42px, 5vw, 82px);
    line-height: 1;
    margin: 12px 0 5px;
    letter-spacing: 0.03em;
}
h1 span {
    color: #ff7546;
}
header b {
    letter-spacing: 6px;
    margin-left: 3px;
}
.north {
    right: 4%;
    top: 5%;
    color: #fff8df;
    border: 1px solid #fff9;
    border-radius: 50%;
    width: 52px;
    height: 52px;
    text-align: center;
    font-size: 26px;
    line-height: 26px;
    padding-top: 4px;
}
small {
    display: block;
    font: bold 11px Arial;
}
.pin {
    translate: -50% -100%;
    margin-top: -13px;
    display: flex;
    align-items: center;
    padding: 4px 13px 4px 4px;
    white-space: nowrap;
    gap: 7px;
}
.pin:after {
    content: '';
    position: absolute;
    width: 3px;
    height: 14px;
    background: inherit;
    left: 50%;
    bottom: -12px;
}
i {
    font: 700 12px/26px Arial;
    border-radius: 50%;
    background: #193d48;
    color: white;
    width: 26px;
}
.chosen,
.start {
    color: white;
    background: #ef572e;
}
.chosen i {
    background: #fff8e5;
    color: #dc411f;
}
section {
    bottom: 5%;
    left: 50%;
    translate: -50%;
    display: flex;
    align-items: center;
    gap: 40px;
    padding: 19px 22px 19px 26px;
    background: #fff9ebfa;
    box-shadow: 0 16px 60px #053b5044;
    border-radius: 23px;
    white-space: nowrap;
}
.trip .brand {
    color: #427479;
    letter-spacing: 1px;
}
.trip strong {
    font-size: 22px;
    display: block;
    margin: 5px 0 2px;
}
p {
    margin: 0;
    font-size: 13px;
    color: #4b6368;
}
.buttons,
nav,
.touch {
    display: flex;
    gap: 9px;
}
.buttons button {
    box-shadow: none;
    padding: 15px 19px;
}
.secondary {
    background: #e5ede6;
}
nav {
    top: 20px;
    left: 22px;
}
aside,
.guide {
    background: #102d39dc;
    color: #fff9eb;
    padding: 10px 16px;
    border-radius: 16px;
}
aside {
    left: 22px;
    bottom: 25px;
}
aside strong {
    font: 700 30px Arial;
    font-variant-numeric: tabular-nums;
}
.guide {
    bottom: 16px;
    left: 50%;
    translate: -50%;
    font-size: 12px;
    white-space: nowrap;
    animation: fade 1s 5s forwards;
}
@keyframes fade {
    to {
        opacity: 0;
    }
}
#route {
    width: 180px;
    top: 20px;
    right: 20px;
    background: #0e394bcc;
    border-radius: 20px;
}
.touch {
    display: none;
}
@media (pointer: coarse), (max-width: 850px) {
    .guide {
        display: none;
    }
    .touch {
        display: flex;
        bottom: max(22px, env(safe-area-inset-bottom));
        left: 3%;
        right: 3%;
        gap: 8px;
    }
    .touch button {
        background: #103543c9;
        color: white;
        width: min(16vw, 68px);
        height: 59px;
        padding: 0;
        font-size: 20px;
    }
    .touch button:nth-child(3) {
        margin-left: auto;
        font-size: 14px;
    }
    .touch button:active {
        background: #ef572e;
    }
    aside {
        bottom: 99px;
        font-size: 12px;
        padding: 5px 11px;
        left: 3%;
    }
    aside strong {
        font-size: 21px;
    }
    nav {
        left: 3%;
        top: 14px;
        gap: 4px;
    }
    nav button {
        font-size: 12px;
        padding: 9px 11px;
    }
    #route {
        top: 60px;
        right: 3%;
        width: 110px;
    }
}
@media (max-width: 680px), (max-height: 600px) {
    header {
        top: 4%;
    }
    h1 {
        font-size: 38px;
        margin: 5px 0;
    }
    header b,
    .brand {
        font-size: 9px;
    }
    section {
        gap: 13px;
        border-radius: 18px;
        padding: 13px 16px;
        bottom: 3%;
    }
    .buttons button {
        padding: 11px 14px;
        font-size: 13px;
    }
    .trip strong {
        font-size: 18px;
    }
    .trip p {
        font-size: 12px;
    }
    .pin {
        font-size: 11px;
        gap: 4px;
        padding: 3px 8px 3px 3px;
    }
    i {
        font-size: 10px;
        line-height: 20px;
        width: 20px;
    }
}
@media (max-width: 580px) and (orientation: portrait) {
    section {
        display: block;
        width: 90%;
        bottom: max(4%, env(safe-area-inset-bottom));
        padding: 18px;
    }
    .buttons {
        margin-top: 13px;
    }
    .buttons button {
        flex: 1;
        padding-inline: 4px;
    }
}
@media (max-height: 500px) {
    .trip p,
    .trip .brand,
    header b {
        display: none;
    }
    section {
        padding: 6px 12px;
    }
    .trip strong {
        font-size: 14px;
    }
    .buttons button {
        padding: 8px 12px;
    }
    .north {
        display: none;
    }
}
.departures,
.parked {
    position: absolute;
    left: 50%;
    translate: -50%;
    display: flex;
    gap: 4px;
    padding: 4px;
    background: #123542ea;
    color: white;
    white-space: nowrap;
    border-radius: 26px;
}
.departures {
    bottom: calc(100% + 8px);
}
.departures button {
    color: #fff9e6;
    background: none;
    padding: 8px 13px;
    box-shadow: none;
    font-size: 12px;
}
.departures button[aria-pressed='true'] {
    background: #ed592f;
}
.parked {
    top: 24%;
    padding: 10px 19px;
    background: #146558;
}
@media (max-height: 500px) {
    .departures {
        bottom: auto;
        top: 0;
        transform: translateY(-105%);
    }
    .departures button {
        padding: 5px 9px;
    }
}
@media (max-width: 420px) {
    .departures button {
        padding: 8px 7px;
        font-size: 11px;
    }
}
</style>
