<script setup lang="ts">
import { computed, ref } from 'vue'

type Project = { title: string; description: string; url: string; cover: string; visible: boolean }
type Draft = { revision: number; projects: Project[] }
type Whisper = { id: string; message: string; position: [number, number, number]; createdAt: number }
type Status = 'pending' | 'approved' | 'discarded'
const statusLabels: Record<Status,string> = { pending: '待审核', approved: '已公开', discarded: '已拒绝／撤下' }
const tabs: Status[] = ['pending','approved','discarded']
const formKey = ref('')
const token = ref('')
const ready = ref(false)
const busy = ref(false)
const panel = ref<'projects'|'whispers'>('projects')
const draft = ref<Draft>({ revision: 0, projects: [] })
const baseline = ref('')
const dirty = computed(() => JSON.stringify(draft.value.projects) !== baseline.value)
const preview = ref(false)
const status = ref<Status>('pending')
const page = ref(0)
const whispers = ref<Whisper[]>([])
const error = ref('')
const note = ref('')
const confirmation = ref<{ title: string; text: string; run: () => Promise<void> } | null>(null)

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const headers: Record<string,string> = { Authorization: 'Bearer ' + token.value }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch('/api/admin/' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' })
    const data = await response.json().catch(() => null)
    if (response.status === 401) { ready.value = false; token.value = ''; formKey.value = '' }
    if (!response.ok) throw new Error(data?.error || '请求失败，请稍后再试')
    return data
}

async function action(fn: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    note.value = ''
    try { await fn() } catch (e) { error.value = e instanceof Error ? e.message : '操作失败' }
    finally { busy.value = false }
}

function apply(next: Draft) {
    draft.value = next
    baseline.value = JSON.stringify(next.projects)
}

function login() {
    return action(async () => {
        token.value = formKey.value.trim()
        apply(await api<Draft>('projects'))
        formKey.value = ''
        ready.value = true
    })
}

function logout() {
    ready.value = false
    token.value = ''
    whispers.value = []
    panel.value = 'projects'
    preview.value = false
    draft.value = { revision: 0, projects: [] }
    error.value = ''
    note.value = ''
}

function add() { draft.value.projects.push({ title: '', description: '', url: '', cover: '', visible: false }) }
function move(i: number, offset: number) {
    const rows = draft.value.projects
    const dest = i + offset
    if (dest >= 0 && dest < rows.length) { const [row] = rows.splice(i, 1); rows.splice(dest, 0, row) }
}
function save(publish: boolean) {
    return action(async () => {
        apply(await api<Draft>(publish ? 'projects/publish' : 'projects', publish ? 'POST' : 'PUT', draft.value))
        note.value = publish ? '已发布，玩家重新打开游戏后可看到更新。' : '草稿已保存，游戏里的内容没有变化。'
    })
}
function confirmPublish() {
    const count = draft.value.projects.filter(p => p.visible).length
    confirmation.value = { title: '发布项目变更？', text: count ? `将公开展示 ${count} 个项目，未勾选的不会显示。` : '这次发布后，项目区不会展示任何项目。', run: () => save(true) }
}

function refreshDraft() {
    const run = () => action(async () => { apply(await api<Draft>('projects')); note.value = '草稿已重新载入。' })
    if (dirty.value) confirmation.value = { title: '重新载入草稿？', text: '这会丢弃当前尚未保存的编辑。', run }
    else void run()
}

async function fetchWhispers(kind = status.value, dest = page.value) {
    const rows = await api<Whisper[]>(`whispers?status=${kind}&page=${dest}`)
    status.value = kind; page.value = dest; whispers.value = rows
}
function showWhispers() {
    panel.value = 'whispers'
    return action(() => fetchWhispers('pending',0))
}
function moderate(row: Whisper, kind: 'approve'|'delete') {
    const run = () => action(async () => {
        await api(`whispers/${row.id}/${kind}`, 'POST')
        whispers.value = whispers.value.filter(w => w.id !== row.id)
        note.value = kind === 'approve' ? '留言已通过，很快会同步到地图。' : '留言已撤下或拒绝，正文已清除。'
        await fetchWhispers(status.value, page.value)
    })
    if (kind === 'approve') void run()
    else confirmation.value = { title: status.value === 'approved' ? '撤下这条留言？' : '拒绝这条留言？', text: '按现有审核规则，正文将被清除，不能恢复。', run }
}
function confirmAction() {
    const run = confirmation.value?.run
    confirmation.value = null
    if (run) void run()
}
function https(value: string) {
    try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : '' }
    catch { return '' }
}
const time = new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Shanghai'})
</script>

<template>
    <main>
        <header class="mast">
            <div><p class="eyebrow">CHENG WORLD / 管理后台</p><h1>{{ ready ? '内容管理' : '管理员登录' }}</h1></div>
            <button v-if="ready" :disabled="busy" class="quiet" @click="logout">退出</button>
        </header>
        <p v-if="error" class="feedback error" role="alert">{{ error }}</p>
        <p v-if="note" class="feedback" role="status">{{ note }}</p>

        <form v-if="!ready" class="card login" @submit.prevent="login">
            <p>输入管理员密钥。密钥不保存在浏览器里，刷新后需要重新输入。</p>
            <label>管理密钥<input v-model="formKey" required type="password" autocomplete="off" spellcheck="false"></label>
            <button class="primary" :disabled="busy || !formKey.trim()">登录</button>
        </form>

        <template v-else>
            <nav aria-label="管理菜单">
                <button :aria-pressed="panel === 'projects'" :disabled="busy" @click="panel='projects'; error=''; note=''">项目管理</button>
                <button :aria-pressed="panel === 'whispers'" :disabled="busy" @click="showWhispers">留言审核</button>
            </nav>
            <section v-if="panel === 'projects'">
                <div class="toolbar"><div><h2>项目展区</h2><small>{{ dirty ? '有未保存的编辑' : '只有发布后的项目对玩家可见' }}</small></div>
                    <div class="buttons"><button :disabled="busy" @click="refreshDraft">重新载入</button><button :disabled="busy" @click="preview=!preview">{{ preview ? '返回编辑' : '预览' }}</button><button :disabled="busy" @click="save(false)">保存草稿</button><button class="primary" :disabled="busy" @click="confirmPublish">发布</button></div>
                </div>
                <template v-if="preview">
                    <p v-if="!draft.projects.some(p => p.visible)" class="card">当前草稿没有勾选上架的项目。</p>
                    <div class="preview">
                        <article v-for="(p,i) in draft.projects.filter(p => p.visible)" :key="i" class="card">
                            <img v-if="https(p.cover)" :src="https(p.cover)" alt="项目封面" crossorigin="anonymous">
                            <h3>{{ p.title || '未填写项目名' }}</h3><p>{{ p.description }}</p>
                            <a v-if="https(p.url)" :href="https(p.url)" target="_blank" rel="noopener noreferrer">打开项目 ↗</a>
                        </article>
                    </div>
                </template>
                <template v-else>
                    <fieldset v-for="(p,i) in draft.projects" :key="i" :disabled="busy" class="card project">
                        <legend>项目 {{ i + 1 }}</legend>
                        <label>名称<input v-model="p.title" maxlength="48"></label>
                        <label>项目链接<input v-model="p.url" type="url" placeholder="https://"></label>
                        <label class="wide">封面链接<input v-model="p.cover" type="url" placeholder="HTTPS 图片地址（须允许跨域读取）"></label>
                        <label class="wide">简介<textarea v-model="p.description" maxlength="160" rows="2"></textarea></label>
                        <div class="wide buttons"><label class="check"><input v-model="p.visible" type="checkbox"> 发布时上架</label>
                            <button :disabled="i===0" @click="move(i,-1)">上移</button>
                            <button :disabled="i===draft.projects.length-1" @click="move(i,1)">下移</button>
                            <button class="quiet" @click="draft.projects.splice(i,1)">从草稿移除</button>
                        </div>
                    </fieldset>
                    <button :disabled="busy || draft.projects.length >= 40" @click="add">＋ 添加项目</button>
                </template>
            </section>
            <section v-else>
                <div class="toolbar"><div><h2>地图留言</h2><small>仅通过审核的留言会在游戏中公开。</small></div><button :disabled="busy" @click="action(() => fetchWhispers())">刷新</button></div>
                <div class="buttons">
                    <button v-for="tab in tabs" :key="tab" :aria-pressed="status===tab" :disabled="busy" @click="action(() => fetchWhispers(tab,0))">{{ statusLabels[tab] }}</button>
                </div>
                <p v-if="!whispers.length && !busy" class="card">这一页没有留言。</p>
                <article v-for="row in whispers" :key="row.id" class="card whisper">
                    <div><h3>{{ row.message || '正文已清除' }}</h3>
                        <small>{{ time.format(row.createdAt) }} 北京时间 · 地图坐标 {{ row.position.map(n => n.toFixed(1)).join(', ') }}</small></div>
                    <div v-if="status!=='discarded'" class="buttons">
                        <button v-if="status==='pending'" class="primary" :disabled="busy" @click="moderate(row,'approve')">通过</button>
                        <button :disabled="busy" @click="moderate(row,'delete')">{{ status==='pending' ? '拒绝' : '撤下' }}</button>
                    </div>
                </article>
                <div class="buttons"><button :disabled="busy || page===0" @click="action(() => fetchWhispers(status,page-1))">上一页</button><small>第 {{ page+1 }} 页</small><button :disabled="busy || whispers.length<50" @click="action(() => fetchWhispers(status,page+1))">下一页</button></div>
            </section>
        </template>
        <div v-if="confirmation" class="overlay" @keydown.esc="confirmation=null">
            <section class="card confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
                <h3 id="confirm-title">{{ confirmation.title }}</h3><p>{{ confirmation.text }}</p>
                <div class="buttons"><button @click="confirmation=null">取消</button><button class="primary" @click="confirmAction">确认</button></div>
            </section>
        </div>
    </main>
</template>
