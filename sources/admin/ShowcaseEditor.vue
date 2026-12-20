<script setup lang="ts">
import { computed, ref } from 'vue'
import { Button } from './ui/button'
import Input from './ui/input/Input.vue'
import Switch from './ui/switch/Switch.vue'
import Textarea from './ui/textarea/Textarea.vue'
import { showcaseLanguages, type Showcase, type ShowcaseLanguage, type ShowcaseSocial } from './showcase'

const props = defineProps<{ content: Showcase; busy: boolean }>()
const section = ref<'profile'|'social'|'lab'>('profile')
const language = ref<ShowcaseLanguage>('zh-CN')
const profile = computed(() => props.content.profile[language.value])
const socialKeys = new WeakMap<ShowcaseSocial, number>()
let nextKey = 0
function socialKey(row: ShowcaseSocial) {
    if (!socialKeys.has(row)) socialKeys.set(row, ++nextKey)
    return socialKeys.get(row)
}
const slots = [0,1,2,3,4,5,6,7]
const usedSlots = computed(() => new Set(props.content.social.map(row => row.slot)))
function addSocial() {
    const slot = slots.find(n => !usedSlots.value.has(n))
    if (slot !== undefined) props.content.social.push({ name: '', url: '', slot, visible: false })
}
function addLab() {
    if (props.content.lab.length < 24) {
        props.content.lab.push({ id: 'exhibit-' + crypto.randomUUID(), title: '', description: '', url: '', cover: '', visible: false })
    }
}
function moveLab(index: number, direction: -1|1) {
    const rows = props.content.lab
    const to = index + direction
    const row = rows[index]
    if (!row || to < 0 || to >= rows.length) return
    rows.splice(index, 1)
    rows.splice(to, 0, row)
}
</script>

<template>
    <div class="surface showcase-nav">
        <div class="buttons" role="group" aria-label="地图展台类型">
            <Button :aria-pressed="section==='profile'" @click="section='profile'">个人资料</Button>
            <Button :aria-pressed="section==='social'" @click="section='social'">社交展台</Button>
            <Button :aria-pressed="section==='lab'" @click="section='lab'">实验室</Button>
        </div>
        <p>这里的内容会在发布后公开。保存草稿不会改变游戏。</p>
    </div>

    <fieldset v-if="section==='profile'" class="surface project" :disabled="busy">
        <div class="project-head">
            <div class="row-title"><div><strong>个人资料</strong><p>开场介绍和「技术与兴趣」展台名称</p></div></div>
        </div>
        <div class="project-fields">
            <div class="wide buttons" role="group" aria-label="编辑语言">
                <Button v-for="(label, key) in showcaseLanguages" :key="key" :aria-pressed="language===key" @click="language=key">{{ label }}</Button>
            </div>
            <label>显示名称<Input v-model="profile.name" maxlength="32" /></label>
            <label>职业<Input v-model="profile.role" maxlength="64" /></label>
            <label class="wide">开场简介<Textarea v-model="profile.intro" maxlength="260" rows="3" /></label>
            <label class="wide">技术与兴趣展台名称<Input v-model="profile.careerTitle" maxlength="36" /></label>
        </div>
    </fieldset>

    <div v-else-if="section==='social'" class="showcase-list">
        <div v-if="!content.social.length" class="surface empty"><h3>还没有社交展台链接</h3><p>在地图已预留的台位上增加 GitHub 等公开链接。</p></div>
        <fieldset v-for="row in content.social" :key="socialKey(row)" class="surface project" :disabled="busy">
            <div class="project-head"><strong>{{ row.name || '新社交链接' }}</strong><span class="badge" :class="row.visible ? 'green' : 'neutral'">{{ row.visible ? '发布后展示' : '发布后隐藏' }}</span></div>
            <div class="project-fields">
                <label>展台名称<Input v-model="row.name" maxlength="32" /></label>
                <label>地图台位<select v-model="row.slot"><option v-for="slot in slots" :key="slot" :value="slot" :disabled="slot!==row.slot && usedSlots.has(slot)">{{ slot + 1 }} 号</option></select></label>
                <label class="wide">链接<Input v-model="row.url" type="url" inputmode="url" maxlength="1024" placeholder="https://" /></label>
                <div class="wide showcase-row-actions"><label class="toggle" :for="'show-social-'+socialKey(row)"><Switch :id="'show-social-'+socialKey(row)" v-model="row.visible" />发布后展示</label><Button variant="ghost" class="danger" @click="content.social.splice(content.social.indexOf(row),1)">移出草稿</Button></div>
            </div>
        </fieldset>
        <Button class="add" :disabled="busy || content.social.length>=8" @click="addSocial">添加社交链接</Button>
    </div>

    <div v-else class="showcase-list">
        <div class="surface showcase-nav"><p>用上下移调整展示顺序。封面可使用支持跨域访问的 HTTPS 图片；留空时原有作品保留原图，新作品用占位图。</p></div>
        <div v-if="!content.lab.length" class="surface empty"><h3>还没有实验室作品</h3><p>可以添加新的互动作品，也可以保持空展台。</p></div>
        <fieldset v-for="(row, i) in content.lab" :key="row.id" class="surface project" :disabled="busy">
            <div class="project-head">
                <div class="row-title"><div><strong>{{ row.title || '新实验室作品' }}</strong><p>第 {{ i+1 }} 位 · {{ row.visible ? '发布后展示' : '发布后隐藏' }}</p></div></div>
                <div class="buttons"><Button size="icon" :disabled="i===0" aria-label="上移作品" @click="moveLab(i,-1)"><svg class="icon" aria-hidden="true"><use href="#cw-up"/></svg></Button><Button size="icon" :disabled="i===content.lab.length-1" aria-label="下移作品" @click="moveLab(i,1)"><svg class="icon" aria-hidden="true"><use href="#cw-down"/></svg></Button></div>
            </div>
            <div class="project-fields">
                <label>作品名称<Input v-model="row.title" maxlength="64" /></label>
                <label>作品链接<Input v-model="row.url" type="url" inputmode="url" maxlength="1024" placeholder="https://" /></label>
                <label class="wide">作品介绍 <small>可选</small><Input v-model="row.description" maxlength="120" /></label>
                <label class="wide">封面图片 <small>可选</small><Input v-model="row.cover" type="url" inputmode="url" maxlength="1024" placeholder="https://" /></label>
                <div class="wide showcase-row-actions"><label class="toggle" :for="'show-lab-'+row.id"><Switch :id="'show-lab-'+row.id" v-model="row.visible" />发布后展示</label><Button variant="ghost" class="danger" @click="content.lab.splice(i,1)">移出草稿</Button></div>
            </div>
        </fieldset>
        <Button class="add" :disabled="busy || content.lab.length>=24" @click="addLab">添加实验室作品</Button>
    </div>
</template>
