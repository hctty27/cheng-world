<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from './ui/alert-dialog'
import { Button } from './ui/button'
import Input from './ui/input/Input.vue'
import Switch from './ui/switch/Switch.vue'
import Textarea from './ui/textarea/Textarea.vue'
import ShowcaseEditor from './ShowcaseEditor.vue'
import VisitorLogPanel, { type VisitPage } from './VisitorLogPanel.vue'
import type { ShowcaseDraft } from './showcase'

type Project = { title: string; description: string; url: string; cover: string; visible: boolean }
type Draft = { revision: number; projects: Project[] }
type Whisper = { id: string; message: string; position: [number, number, number]; createdAt: number }
type Season = { revision: number; enabled: boolean; from: string; through: string }
type Status = 'pending' | 'approved' | 'discarded'
const statusLabels: Record<Status,string> = { pending: '待审核', approved: '已公开', discarded: '已拒绝／撤下' }
const tabs: Status[] = ['pending','approved','discarded']
const ready = ref(false)
const busy = ref(false)
const panel = ref<'projects'|'whispers'|'seasons'|'showcase'|'visits'>('projects')
const panelCopy = {
    projects: { crumb: '项目', title: '项目展区', intro: '编辑游戏里展示的作品。保存草稿不会改变玩家看到的内容。' },
    whispers: { crumb: '留言', title: '地图留言', intro: '审核玩家留在地图上的留言，只有通过的留言才会公开。' },
    showcase: { crumb: '地图展台', title: '个人资料与地图展台', intro: '编辑开场资料、社交链接和实验室作品，发布后玩家刷新即可看到。' },
    visits: { crumb: '访客', title: '访客日志', intro: '区分到访和实际驾驶，查看最近的访问时间、游玩时长和 IP。' },
    seasons: { crumb: '节日活动', title: '节日活动', intro: '管理原地图里的节日布置。日期每年重复，按北京时间计算。' },
}
const season = ref<Season | null>(null)
const seasonBaseline = ref('')
const seasonDirty = computed(() => season.value !== null && JSON.stringify(season.value) !== seasonBaseline.value)
const maxDay = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
function isSeasonDate(value: string) {
    if (!/^\d{2}-\d{2}$/.test(value)) return false
    const [month, day] = value.split('-').map(Number)
    return month >= 1 && month <= 12 && day >= 1 && day <= maxDay[month - 1]
}
const seasonDatesValid = computed(() => !!season.value && isSeasonDate(season.value.from) && isSeasonDate(season.value.through))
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
const workspaceHeading = ref<HTMLHeadingElement | null>(null)
let confirmationTrigger: HTMLElement | null = null
const status = ref<Status>('pending')
const page = ref(0)
const whispers = ref<Whisper[]>([])
const error = ref('')
const note = ref('')
type Confirmation = { title: string; text: string; run: () => Promise<void> }
const confirmation = ref<Confirmation | null>(null)

function openConfirmation(details: Confirmation, trigger: EventTarget | null) {
    confirmationTrigger = trigger instanceof HTMLElement ? trigger : null
    confirmation.value = details
}

function restoreConfirmationFocus(event: Event) {
    event.preventDefault()
    const trigger = confirmationTrigger
    if (trigger?.isConnected && !trigger.matches(':disabled')) trigger.focus()
    else workspaceHeading.value?.focus({ preventScroll: true })
    confirmationTrigger = null
}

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

const visitReport = ref<VisitPage | null>(null)
const visitPage = ref(0)
function loadVisits(page = 0) {
    return action(async () => {
        visitReport.value = await api<VisitPage>(`visits?page=${page}`)
        visitPage.value = page
    })
}
function showVisits() {
    panel.value = 'visits'
    return loadVisits()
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
function confirmPublish(event: MouseEvent) {
    const count = draft.value.projects.filter(p => p.visible).length
    openConfirmation({ title: '发布项目变更？', text: count ? `将公开展示 ${count} 个项目，未勾选的不会显示。` : '这次发布后，项目区不会展示任何项目。', run: () => save(true) }, event.currentTarget)
}

function refreshDraft(event: MouseEvent) {
    const run = () => action(async () => { apply(await api<Draft>('projects')); note.value = '草稿已重新载入。' })
    if (dirty.value) openConfirmation({ title: '重新载入草稿？', text: '这会丢弃当前尚未保存的编辑。', run }, event.currentTarget)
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
function applySeason(next: Season) {
    season.value = next
    seasonBaseline.value = JSON.stringify(next)
}
function loadSeason() {
    return action(async () => applySeason(await api<Season>('world-season')))
}
function showSeasons() {
    panel.value = 'seasons'
    error.value = ''
    note.value = ''
    if (!season.value) void loadSeason()
}
function reloadSeason(event: MouseEvent) {
    if (seasonDirty.value) openConfirmation({ title: '重新载入节日设置？', text: '尚未保存的修改会丢失。', run: loadSeason }, event.currentTarget)
    else void loadSeason()
}
function confirmSeason(event: MouseEvent) {
    const settings = season.value
    if (!settings || !seasonDatesValid.value || !seasonDirty.value) return
    openConfirmation({
        title: '发布节日设置？',
        text: settings.enabled ? `圣诞区将于每年 ${settings.from} 至 ${settings.through} 开放（含首尾两天）。玩家重新打开游戏后生效。` : '圣诞树、礼物和互动将在玩家下次打开游戏时隐藏。',
        run: () => action(async () => {
            applySeason(await api<Season>('world-season', 'PUT', settings))
            note.value = '节日设置已发布，玩家重新打开游戏后生效。'
        })
    }, event.currentTarget)
}
const showcase = ref<ShowcaseDraft | null>(null)
const showcaseBaseline = ref('')
const showcaseDirty = computed(() => !!showcase.value && JSON.stringify(showcase.value.content) !== showcaseBaseline.value)
function applyShowcase(next: ShowcaseDraft) {
    showcase.value = next
    showcaseBaseline.value = JSON.stringify(next.content)
}
function loadShowcase() {
    return action(async () => applyShowcase(await api<ShowcaseDraft>('world-showcase')))
}
function showShowcase() {
    panel.value = 'showcase'
    error.value = ''
    note.value = ''
    if (!showcase.value) void loadShowcase()
}
function reloadShowcase(event: MouseEvent) {
    if (showcaseDirty.value) openConfirmation({ title: '重新载入展台草稿？', text: '尚未保存的编辑会丢失，线上内容不会改变。', run: loadShowcase }, event.currentTarget)
    else void loadShowcase()
}
function saveShowcase(publish: boolean) {
    return action(async () => {
        if (!showcase.value) return
        const { revision, content } = showcase.value
        applyShowcase(await api<ShowcaseDraft>(publish ? 'world-showcase/publish' : 'world-showcase', publish ? 'POST' : 'PUT', { revision, content }))
        note.value = publish ? '地图展台已发布，玩家重新打开游戏后生效。' : '草稿已保存，线上内容没有变化。'
    })
}
function confirmShowcase(event: MouseEvent) {
    if (!showcase.value) return
    const { social, lab } = showcase.value.content
    const text = `将公开更新三种语言的个人资料，并展示 ${social.filter(p => p.visible).length} 个社交链接、${lab.filter(p => p.visible).length} 个实验室作品。未启用的条目不会展示。`
    openConfirmation({ title: '发布地图展台？', text, run: () => saveShowcase(true) }, event.currentTarget)
}
function moderate(row: Whisper, kind: 'approve'|'delete', event: MouseEvent) {
    const run = () => action(async () => {
        await api(`whispers/${row.id}/${kind}`, 'POST')
        whispers.value = whispers.value.filter(w => w.id !== row.id)
        note.value = kind === 'approve' ? '留言已通过，很快会同步到地图。' : '留言已撤下或拒绝，正文已清除。'
        await fetchWhispers(status.value, page.value)
    })
    if (kind === 'approve') void run()
    else openConfirmation({ title: status.value === 'approved' ? '撤下这条留言？' : '拒绝这条留言？', text: '按现有审核规则，正文将被清除，不能恢复。', run }, event.currentTarget)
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
        <symbol id="cw-visits" viewBox="0 0 24 24"><path d="M4 19h16M8 16v-4m4 4V8m4 8V5"/></symbol>
        <symbol id="cw-chat" viewBox="0 0 24 24"><path d="M20 12a8 8 0 0 1-8 8 8 8 0 0 1-3.5-.8L4 20l.8-4.5A8 8 0 1 1 20 12Z"/><path d="M8.5 12h7"/></symbol>
        <symbol id="cw-calendar" viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 4v4m8-4v4M4 11h16m-12 4h3"/></symbol>
        <symbol id="cw-world" viewBox="0 0 24 24"><path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2V6Zm6-2v14m6-12v14"/></symbol>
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
                <Button :aria-current="panel === 'projects' ? 'page' : undefined" :disabled="busy" @click="panel='projects'; error=''; note=''"><svg class="icon" aria-hidden="true"><use :href="'#cw-grid'"/></svg>项目管理</Button>
                <Button :aria-current="panel === 'whispers' ? 'page' : undefined" :disabled="busy" @click="showWhispers"><svg class="icon" aria-hidden="true"><use :href="'#cw-chat'"/></svg>留言审核</Button>
                <Button :aria-current="panel === 'seasons' ? 'page' : undefined" :disabled="busy" @click="showSeasons"><svg class="icon" aria-hidden="true"><use href="#cw-calendar"/></svg>节日活动</Button>
                <Button :aria-current="panel === 'showcase' ? 'page' : undefined" :disabled="busy" @click="showShowcase"><svg class="icon" aria-hidden="true"><use href="#cw-world"/></svg>地图展台</Button>
                <Button :aria-current="panel === 'visits' ? 'page' : undefined" :disabled="busy" @click="showVisits"><svg class="icon" aria-hidden="true"><use href="#cw-visits"/></svg>访客日志</Button>
            </nav>
            <div class="rail-foot">
                <a href="https://cw.hcsi.cc/" target="_blank" rel="noopener noreferrer"><svg class="icon" aria-hidden="true"><use :href="'#cw-out'"/></svg><span>打开游戏</span></a>
                <Button v-if="ready" :disabled="busy" @click="logout" aria-label="退出登录"><svg class="icon" aria-hidden="true"><use :href="'#cw-logout'"/></svg><span>退出登录</span></Button>
            </div>
        </aside>
        <main class="workspace" :aria-busy="busy">
            <div class="workspace-inner">
                <header class="pagehead">
                    <div><p class="eyebrow">内容管理 <span>/</span> {{ ready ? panelCopy[panel].crumb : '登录' }}</p>
                    <h1 ref="workspaceHeading" tabindex="-1">{{ ready ? panelCopy[panel].title : '管理后台' }}</h1>
                    <p class="intro">{{ ready ? panelCopy[panel].intro : '使用 Cloudflare 邮箱登录进入后台。' }}</p></div>
                </header>
                <div v-if="error || note" class="feedback" :class="{ error }" :role="error ? 'alert' : 'status'">{{ error || note }}</div>
                <section v-if="!ready" class="surface empty" aria-live="polite">
                    <p v-if="busy">正在验证 Cloudflare 邮箱登录…</p>
                    <template v-else>
                        <h2>未能载入后台</h2>
                        <p>试试重新加载，或退出后重新使用邮箱验证码。</p>
                        <div class="buttons"><Button as="a" variant="default" href="/admin/">重新加载</Button><Button @click="logout">退出登录</Button></div>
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
                        <Button :disabled="busy" @click="preview=!preview"><svg class="icon" aria-hidden="true"><use :href="'#cw-eye'"/></svg>{{ preview ? '返回编辑' : '预览效果' }}</Button>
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
                                <div class="buttons order"><Button size="icon" :disabled="i===0" @click="move(i,-1)" aria-label="上移项目" title="上移"><svg class="icon" aria-hidden="true"><use :href="'#cw-up'"/></svg></Button>
                                <Button size="icon" :disabled="i===draft.projects.length-1" @click="move(i,1)" aria-label="下移项目" title="下移"><svg class="icon" aria-hidden="true"><use :href="'#cw-down'"/></svg></Button></div>
                            </div>
                            <div class="project-fields">
                                <label>名称<Input v-model="p.title" maxlength="48" placeholder="例如 OpenShell" /></label>
                                <label>项目链接<Input v-model="p.url" type="url" placeholder="https://" /></label>
                                <label class="wide">封面链接 <small>可选</small><Input v-model="p.cover" type="url" placeholder="支持跨域读取的 HTTPS 图片地址" /></label>
                                <label class="wide">简介<Textarea v-model="p.description" maxlength="160" rows="2" placeholder="一句话介绍这个作品" /></label>
                            </div>
                            <div class="project-foot">
                                <label class="toggle" :for="`project-visible-${projectKey(p)}`"><Switch :id="`project-visible-${projectKey(p)}`" v-model="p.visible" :disabled="busy" />发布时上架</label>
                                <Button variant="ghost" class="danger" @click="draft.projects.splice(i,1)">从草稿移除</Button>
                            </div>
                        </fieldset>
                        <Button class="add" :disabled="busy || draft.projects.length >= 40" @click="add"><svg class="icon" aria-hidden="true"><use :href="'#cw-plus'"/></svg>添加项目</Button>
                    </template>
                    <div class="savebar">
                        <Button variant="ghost" class="reload" :disabled="busy" @click="refreshDraft"><svg class="icon" aria-hidden="true"><use :href="'#cw-refresh'"/></svg>重新载入</Button>
                        <div class="buttons"><Button :disabled="busy" @click="save(false)">保存草稿</Button><Button variant="default" :disabled="busy" @click="confirmPublish">发布变更</Button></div>
                    </div>
                </section>
                <section v-else-if="panel === 'whispers'" aria-label="留言审核列表">
                    <div class="reviewbar surface">
                        <div class="filters" role="group" aria-label="留言状态">
                            <Button v-for="tab in tabs" :key="tab" :aria-pressed="status===tab" :disabled="busy" @click="action(() => fetchWhispers(tab,0))">{{ statusLabels[tab] }}</Button>
                        </div>
                        <Button size="icon" :disabled="busy" @click="action(() => fetchWhispers())" aria-label="刷新留言" title="刷新"><svg class="icon" aria-hidden="true"><use :href="'#cw-refresh'"/></svg></Button>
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
                            <Button v-if="status==='pending'" variant="default" :disabled="busy" @click="moderate(row,'approve',$event)">通过</Button>
                            <Button variant="danger" :disabled="busy" @click="moderate(row,'delete',$event)">{{ status==='pending' ? '拒绝' : '撤下' }}</Button>
                        </div>
                    </article>
                    <div class="pager"><Button :disabled="busy || page===0" @click="action(() => fetchWhispers(status,page-1))">上一页</Button><span>第 {{ page+1 }} 页</span><Button :disabled="busy || whispers.length<50" @click="action(() => fetchWhispers(status,page+1))">下一页</Button></div>
                </section>
                <section v-else-if="panel === 'showcase'" aria-label="个人资料与地图展台配置">
                    <div v-if="!showcase" class="surface empty">
                        <p v-if="busy">正在载入地图展台…</p>
                        <Button v-else @click="loadShowcase">重新载入</Button>
                    </div>
                    <template v-else>
                        <ShowcaseEditor :content="showcase.content" :busy="busy" />
                        <div class="savebar">
                            <Button variant="ghost" :disabled="busy" @click="reloadShowcase">重新载入</Button>
                            <Button :disabled="busy || !showcaseDirty" @click="saveShowcase(false)">保存草稿</Button>
                            <Button variant="default" :disabled="busy" @click="confirmShowcase">发布展台</Button>
                        </div>
                    </template>
                </section>
                <VisitorLogPanel v-else-if="panel === 'visits'" :report="visitReport" :busy="busy" :page="visitPage" @page="loadVisits" />
                <section v-else aria-label="节日配置">
                    <div v-if="!season" class="surface empty">
                        <p v-if="busy">正在读取节日设置…</p>
                        <template v-else><h2>未能载入节日设置</h2><Button @click="loadSeason">重新载入</Button></template>
                    </div>
                    <template v-else>
                        <fieldset class="surface project" :disabled="busy">
                            <legend class="sr-only">河畔圣诞区</legend>
                            <div class="project-head">
                                <div class="project-identity">
                                    <span class="ordinal"><svg class="icon" aria-hidden="true"><use href="#cw-calendar"/></svg></span><h2>河畔圣诞区</h2>
                                </div>
                                <span class="badge" :class="seasonDirty ? 'amber' : 'neutral'"><i></i>{{ seasonDirty ? '有未发布的修改' : '设置已同步' }}</span>
                            </div>
                            <div class="project-fields season-fields">
                                <div class="wide"><label class="toggle" for="season-enabled"><Switch id="season-enabled" v-model="season.enabled" :disabled="busy" />启用圣诞区</label>
                                    <p>关闭后，同时隐藏圣诞树、礼物和打开礼物的互动。</p></div>
                                <label for="season-from">开始日期<Input id="season-from" v-model="season.from" maxlength="5" placeholder="12-01" autocomplete="off" aria-describedby="season-date-hint" /></label>
                                <label for="season-through">结束日期<Input id="season-through" v-model="season.through" maxlength="5" placeholder="12-31" autocomplete="off" aria-describedby="season-date-hint" /></label>
                                <p id="season-date-hint" class="wide">填「月-日」，例如 12-01。含开始和结束当天，像 12-29 至 01-04 可以跨年。</p>
                                <p v-if="!seasonDatesValid" class="wide danger" role="status">请填写有效日期，例如 12-01 或 01-04。</p>
                            </div>
                        </fieldset>
                        <div class="savebar">
                            <Button variant="ghost" @click="reloadSeason" :disabled="busy">重新载入</Button>
                            <Button variant="default" :disabled="busy || !seasonDirty || !seasonDatesValid" @click="confirmSeason">发布设置</Button>
                        </div>
                    </template>
                </section>
            </div>
        </main>
    </div>
    <AlertDialog :open="confirmation !== null" @update:open="(open) => { if (!open) confirmation = null }">
        <AlertDialogContent @close-auto-focus="restoreConfirmationFocus">
            <AlertDialogTitle as="h2">{{ confirmation?.title }}</AlertDialogTitle>
            <AlertDialogDescription>{{ confirmation?.text }}</AlertDialogDescription>
            <div class="buttons"><AlertDialogCancel>取消</AlertDialogCancel><Button variant="default" @click="confirmAction">确认</Button></div>
        </AlertDialogContent>
    </AlertDialog>
</template>
