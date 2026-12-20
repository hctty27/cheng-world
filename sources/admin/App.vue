<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'

type Project = { title: string; description: string; url: string; cover: string; visible: boolean }
type Draft = { revision: number; projects: Project[] }
type Whisper = { id: string; message: string; position: [number, number, number]; createdAt: number }
type Status = 'pending' | 'approved' | 'discarded'
const statusLabels: Record<Status,string> = { pending: '待审核', approved: '已公开', discarded: '已拒绝／撤下' }
const tabs: Status[] = ['pending','approved','discarded']
const ready = ref(false)
const busy = ref(false)
const panel = ref<'projects'|'whispers'>('projects')
const draft = ref<Draft>({ revision: 0, projects: [] })
const baseline = ref('')
const dirty = computed(() => JSON.stringify(draft.value.projects) !== baseline.value)
const preview = ref(false)
const publishedSelection = computed(() => draft.value.projects.filter(p => p.visible))
const projectKeys = new WeakMap<Project, number>()
let nextProjectKey = 0
function projectKey(project: Project) {
    let key = projectKeys.get(project)
    if (key === undefined) { key = nextProjectKey++; projectKeys.set(project, key) }
    return key
}
const dialog = ref<HTMLDialogElement | null>(null)
const status = ref<Status>('pending')
const page = ref(0)
const whispers = ref<Whisper[]>([])
const error = ref('')
const note = ref('')
const confirmation = ref<{ title: string; text: string; run: () => Promise<void> } | null>(null)

watch(confirmation, async () => {
    await nextTick()
    const el = dialog.value
    if (!el) return
    if (confirmation.value && !el.open) el.showModal()
    if (!confirmation.value && el.open) el.close()
})

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const headers: Record<string,string> = method === 'GET' ? {} : { 'X-Cheng-Admin': '1' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch('/api/admin/' + path, { method, headers, credentials: 'same-origin', redirect: 'error', body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' })
    const data = await response.json().catch(() => null)
    if (response.status === 401) ready.value = false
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

onMounted(() => action(async () => {
    apply(await api<Draft>('projects'))
    ready.value = true
}))

function logout() {
    window.location.assign('/cdn-cgi/access/logout')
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
    <svg class="symbols" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <symbol id="cw-grid" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></symbol>
        <symbol id="cw-chat" viewBox="0 0 24 24"><path d="M20 12a8 8 0 0 1-8 8 8 8 0 0 1-3.5-.8L4 20l.8-4.5A8 8 0 1 1 20 12Z"/><path d="M8.5 12h7"/></symbol>
        <symbol id="cw-out" viewBox="0 0 24 24"><path d="M14 5h5v5m0-5-8 8m5 1v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h4"/></symbol>
        <symbol id="cw-logout" viewBox="0 0 24 24"><path d="M10 4H5v16h5m4-12 4 4-4 4m4-4H9"/></symbol>
        <symbol id="cw-refresh" viewBox="0 0 24 24"><path d="M19 10a7 7 0 0 0-12-4L4 9m0-5v5h5m-4 5a7 7 0 0 0 12 4l3-3m0 5v-5h-5"/></symbol>
        <symbol id="cw-eye" viewBox="0 0 24 24"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2"/></symbol>
        <symbol id="cw-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
        <symbol id="cw-up" viewBox="0 0 24 24"><path d="m6 14 6-6 6 6"/></symbol>
        <symbol id="cw-down" viewBox="0 0 24 24"><path d="m6 10 6 6 6-6"/></symbol>
    </svg>
    <div class="shell">
        <aside class="rail">
            <div class="brand"><svg viewBox="0 0 32 32" class="brand-mark" aria-hidden="true"><path d="M4 22 12 9l5 7 3-5 8 11H4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="23" cy="7" r="2" fill="currentColor"/></svg><div><span>CHENG WORLD</span><small>管理后台</small></div></div>
            <nav v-if="ready" class="rail-nav" aria-label="管理菜单">
                <p>工作区</p>
                <button :aria-current="panel === 'projects' ? 'page' : undefined" :disabled="busy" @click="panel='projects'; error=''; note=''"><svg class="icon" aria-hidden="true"><use :href="'#cw-grid'"/></svg>项目管理</button>
                <button :aria-current="panel === 'whispers' ? 'page' : undefined" :disabled="busy" @click="showWhispers"><svg class="icon" aria-hidden="true"><use :href="'#cw-chat'"/></svg>留言审核</button>
            </nav>
            <div class="rail-foot">
                <a href="https://hcsi.cc/" target="_blank" rel="noopener noreferrer"><svg class="icon" aria-hidden="true"><use :href="'#cw-out'"/></svg><span>打开游戏</span></a>
                <button v-if="ready" :disabled="busy" @click="logout" aria-label="退出登录"><svg class="icon" aria-hidden="true"><use :href="'#cw-logout'"/></svg><span>退出登录</span></button>
            </div>
        </aside>
        <main class="workspace" :aria-busy="busy">
            <div class="workspace-inner">
                <header class="pagehead">
                    <div><p class="eyebrow">内容管理 <span>/</span> {{ ready ? (panel === 'projects' ? '项目' : '留言') : '登录' }}</p>
                    <h1>{{ ready ? (panel === 'projects' ? '项目展区' : '地图留言') : '管理后台' }}</h1>
                    <p class="intro">{{ ready ? (panel === 'projects' ? '编辑游戏里展示的作品。保存草稿不会改变玩家看到的内容。' : '审核玩家留在地图上的留言，只有通过的留言才会公开。') : '使用 Cloudflare 邮箱登录进入后台。' }}</p></div>
                </header>
                <div v-if="error || note" class="feedback" :class="{ error }" :role="error ? 'alert' : 'status'">{{ error || note }}</div>
                <section v-if="!ready" class="surface empty" aria-live="polite">
                    <p v-if="busy">正在验证 Cloudflare 邮箱登录…</p>
                    <template v-else>
                        <h2>未能载入后台</h2>
                        <p>试试重新加载，或退出后重新使用邮箱验证码。</p>
                        <div class="buttons"><a class="button primary" href="/admin/">重新加载</a><button @click="logout">退出登录</button></div>
                    </template>
                </section>
                <section v-else-if="panel === 'projects'" aria-label="项目编辑与预览">
                    <div class="overview surface">
                        <div class="numbers">
                            <div><strong>{{ draft.projects.length }}</strong><span>草稿项目</span></div>
                            <div><strong>{{ publishedSelection.length }}</strong><span>计划上架</span></div>
                        </div>
                        <span class="badge" :class="dirty ? 'amber' : 'neutral'"><i></i>{{ dirty ? '有未保存的修改' : '无未保存的修改' }}</span>
                    </div>
                    <div class="sectionbar">
                        <div><h2>{{ preview ? '发布预览' : '编辑项目' }}</h2><p>{{ preview ? '只显示已勾选上架的草稿项目，尚未发布。' : '调整顺序和上架状态，再预览发布效果。' }}</p></div>
                        <button :disabled="busy" @click="preview=!preview"><svg class="icon" aria-hidden="true"><use :href="'#cw-eye'"/></svg>{{ preview ? '返回编辑' : '预览效果' }}</button>
                    </div>
                    <template v-if="preview">
                        <div v-if="!publishedSelection.length" class="surface empty"><h3>还没有计划上架的项目</h3><p>返回编辑，勾选需要展示的项目。</p></div>
                        <div v-else class="preview-grid">
                            <article v-for="p in publishedSelection" :key="projectKey(p)" class="surface preview-card">
                                <div class="cover"><img v-if="https(p.cover)" :src="https(p.cover)" alt="" crossorigin="anonymous" @error="(e) => (e.target as HTMLImageElement).hidden = true" @load="(e) => (e.target as HTMLImageElement).hidden = false"><span aria-hidden="true">{{ p.title.trim().slice(0, 1).toUpperCase() || 'C' }}</span></div>
                                <div class="preview-body"><h3>{{ p.title || '未填写项目名' }}</h3><p>{{ p.description || '还没有简介。' }}</p>
                                <a v-if="https(p.url)" :href="https(p.url)" target="_blank" rel="noopener noreferrer">打开项目 <svg class="icon" aria-hidden="true"><use :href="'#cw-out'"/></svg></a></div>
                            </article>
                        </div>
                    </template>
                    <template v-else>
                        <div v-if="!draft.projects.length" class="surface empty"><h3>还没有草稿项目</h3><p>添加一个作品，让它出现在游戏的项目展区。</p></div>
                        <fieldset v-for="(p,i) in draft.projects" :key="projectKey(p)" :disabled="busy" class="surface project">
                            <legend class="sr-only">项目 {{ i+1 }}</legend>
                            <div class="project-head">
                                <div class="project-identity"><span class="ordinal">{{ String(i+1).padStart(2, '0') }}</span><h3>{{ p.title || '未命名项目' }}</h3></div>
                                <div class="buttons order"><button class="icon-button" :disabled="i===0" @click="move(i,-1)" aria-label="上移项目" title="上移"><svg class="icon" aria-hidden="true"><use :href="'#cw-up'"/></svg></button>
                                <button class="icon-button" :disabled="i===draft.projects.length-1" @click="move(i,1)" aria-label="下移项目" title="下移"><svg class="icon" aria-hidden="true"><use :href="'#cw-down'"/></svg></button></div>
                            </div>
                            <div class="project-fields">
                                <label>名称<input v-model="p.title" maxlength="48" placeholder="例如 OpenShell"></label>
                                <label>项目链接<input v-model="p.url" type="url" placeholder="https://"></label>
                                <label class="wide">封面链接 <small>可选</small><input v-model="p.cover" type="url" placeholder="支持跨域读取的 HTTPS 图片地址"></label>
                                <label class="wide">简介<textarea v-model="p.description" maxlength="160" rows="2" placeholder="一句话介绍这个作品"></textarea></label>
                            </div>
                            <div class="project-foot">
                                <label class="toggle"><input v-model="p.visible" type="checkbox"><span aria-hidden="true"></span>发布时上架</label>
                                <button class="text-button danger" @click="draft.projects.splice(i,1)">从草稿移除</button>
                            </div>
                        </fieldset>
                        <button class="add" :disabled="busy || draft.projects.length >= 40" @click="add"><svg class="icon" aria-hidden="true"><use :href="'#cw-plus'"/></svg>添加项目</button>
                    </template>
                    <div class="savebar">
                        <button class="text-button reload" :disabled="busy" @click="refreshDraft"><svg class="icon" aria-hidden="true"><use :href="'#cw-refresh'"/></svg>重新载入</button>
                        <div class="buttons"><button :disabled="busy" @click="save(false)">保存草稿</button><button class="primary" :disabled="busy" @click="confirmPublish">发布变更</button></div>
                    </div>
                </section>
                <section v-else aria-label="留言审核列表">
                    <div class="reviewbar surface">
                        <div class="filters" role="group" aria-label="留言状态">
                            <button v-for="tab in tabs" :key="tab" :aria-pressed="status===tab" :disabled="busy" @click="action(() => fetchWhispers(tab,0))">{{ statusLabels[tab] }}</button>
                        </div>
                        <button class="icon-button" :disabled="busy" @click="action(() => fetchWhispers())" aria-label="刷新留言" title="刷新"><svg class="icon" aria-hidden="true"><use :href="'#cw-refresh'"/></svg></button>
                    </div>
                    <div v-if="!whispers.length" class="surface empty review-empty">
                        <span class="empty-icon"><svg class="icon" aria-hidden="true"><use :href="'#cw-chat'"/></svg></span>
                        <h2>{{ busy ? '正在读取留言…' : error ? '未能载入留言' : '这一页没有留言' }}</h2><p v-if="!busy && !error">可以切换状态，查看其他留言。</p>
                    </div>
                    <article v-for="row in whispers" :key="row.id" class="surface whisper">
                        <div class="whisper-content"><span class="badge" :class="status==='approved' ? 'green' : status==='pending' ? 'amber' : 'neutral'"><i></i>{{ statusLabels[status] }}</span>
                        <h3>{{ row.message || '正文已清除' }}</h3>
                        <p><time :datetime="new Date(row.createdAt).toISOString()">{{ time.format(row.createdAt) }} 北京时间</time><span>地图坐标 {{ row.position.map(n => n.toFixed(1)).join(', ') }}</span></p></div>
                        <div v-if="status!=='discarded'" class="buttons">
                            <button v-if="status==='pending'" class="primary" :disabled="busy" @click="moderate(row,'approve')">通过</button>
                            <button class="danger" :disabled="busy" @click="moderate(row,'delete')">{{ status==='pending' ? '拒绝' : '撤下' }}</button>
                        </div>
                    </article>
                    <div class="pager"><button :disabled="busy || page===0" @click="action(() => fetchWhispers(status,page-1))">上一页</button><span>第 {{ page+1 }} 页</span><button :disabled="busy || whispers.length<50" @click="action(() => fetchWhispers(status,page+1))">下一页</button></div>
                </section>
            </div>
        </main>
    </div>
    <dialog ref="dialog" class="confirmation" aria-labelledby="confirm-title" aria-describedby="confirm-description" @cancel.prevent="confirmation=null">
        <template v-if="confirmation">
            <h2 id="confirm-title">{{ confirmation.title }}</h2><p id="confirm-description">{{ confirmation.text }}</p>
            <div class="buttons"><button autofocus @click="confirmation=null">取消</button><button class="primary" @click="confirmAction">确认</button></div>
        </template>
    </dialog>
</template>
