<script setup lang="ts">
import { Button } from './ui/button'

type Visit = { id: number; openedAt: string; drivingAt: string | null; lastSeenAt: string; playSeconds: number; ip: string }
export type VisitPage = { rows: Visit[]; todayVisitors: number; todayDrivers: number; medianSeconds: number; hasMore: boolean }
defineProps<{ report: VisitPage | null; busy: boolean; page: number }>()
defineEmits<{ page: [value: number] }>()

const dates = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
})
const metrics = [
    { label: '今日访客', note: '按匿名浏览器去重', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0m5-4a4 4 0 0 1 0 8' },
    { label: '开始驾驶', note: '今日进入游戏的访客', icon: 'M3 16h18m-17 0 2-6a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 6M4 16v3m16-3v3M7 13h2m6 0h2' },
    { label: '有效游玩中位数', note: '仅统计开始驾驶的访客', icon: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0' }
]
function date(value: string) { return dates.format(new Date(value)) }
function duration(seconds: number) {
    if (seconds <= 0) return '不足 30 秒'
    const mins = Math.floor(seconds / 60)
    return mins ? `${mins} 分 ${seconds % 60} 秒` : `${seconds} 秒`
}
function values(data: VisitPage) {
    return [
        data.todayVisitors.toLocaleString('zh-CN'),
        data.todayDrivers.toLocaleString('zh-CN'),
        data.todayDrivers ? duration(data.medianSeconds) : '—'
    ]
}
</script>

<template>
    <section class="visit-panel" aria-label="访客日志">
        <div v-if="!report" class="surface empty">
            <p v-if="busy">正在载入访客日志…</p>
            <Button v-else @click="$emit('page', 0)">重新载入</Button>
        </div>
        <template v-else>
            <section class="visit-summary" aria-label="今日概览">
                <article v-for="(metric, index) in metrics" :key="metric.label" class="surface visit-metric">
                    <div class="visit-metric-label">
                        <span class="visit-metric-icon">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="metric.icon" /></svg>
                        </span>
                        <h2>{{ metric.label }}</h2>
                    </div>
                    <strong :class="{ 'visit-metric-time': index === 2 }">{{ values(report)[index] }}</strong>
                    <p>{{ metric.note }}</p>
                </article>
            </section>
            <section class="surface visit-list" aria-labelledby="recent-visits-title">
                <header class="visit-list-header">
                    <div>
                        <div class="visit-list-title"><h2 id="recent-visits-title">最近访问</h2><span>北京时间</span></div>
                        <p>记录保留 30 天，仅管理员可见完整 IP。</p>
                    </div>
                    <Button :disabled="busy" @click="$emit('page', page)">
                        <svg class="visit-refresh" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-13.7-5.7L3 9m0-5v5h5m-4 4a8 8 0 0 0 13.7 5.7L21 15m0 5v-5h-5"/></svg>
                        {{ busy ? '刷新中…' : '刷新' }}
                    </Button>
                </header>
                <div v-if="report.rows.length === 0" class="visit-empty">
                    <span class="visit-metric-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19h16M8 15v-3m4 3V8m4 7V5"/></svg></span>
                    <h3>暂时没有访客记录</h3>
                    <p>有人打开游戏后，到访记录就会显示在这里。</p>
                </div>
                <template v-else>
                    <div class="visit-table">
                        <table>
                            <thead><tr><th scope="col">进入网站</th><th scope="col">开始驾驶</th><th scope="col">最后活跃</th><th scope="col">有效游玩</th><th scope="col">访客 IP</th></tr></thead>
                            <tbody>
                                <tr v-for="visit in report.rows" :key="visit.id">
                                    <td><time class="visit-first-time" :datetime="visit.openedAt">{{ date(visit.openedAt) }}</time></td>
                                    <td><time v-if="visit.drivingAt" :datetime="visit.drivingAt">{{ date(visit.drivingAt) }}</time><span v-else class="visit-status">未开始</span></td>
                                    <td><time :datetime="visit.lastSeenAt">{{ date(visit.lastSeenAt) }}</time></td>
                                    <td><span :class="{ 'visit-played': visit.playSeconds > 0 }">{{ visit.drivingAt ? duration(visit.playSeconds) : '—' }}</span></td>
                                    <td><code class="visit-ip">{{ visit.ip || '未获得' }}</code></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <div class="visit-cards">
                        <article v-for="visit in report.rows" :key="visit.id" class="visit-card">
                            <div class="visit-card-title">
                                <time class="visit-first-time" :datetime="visit.openedAt">{{ date(visit.openedAt) }}</time>
                                <span class="visit-status" :class="{ 'visit-played': visit.drivingAt }">{{ visit.drivingAt ? '已开始驾驶' : '未开始' }}</span>
                            </div>
                            <dl>
                                <div><dt>开始驾驶</dt><dd><time v-if="visit.drivingAt" :datetime="visit.drivingAt">{{ date(visit.drivingAt) }}</time><span v-else>—</span></dd></div>
                                <div><dt>最后活跃</dt><dd><time :datetime="visit.lastSeenAt">{{ date(visit.lastSeenAt) }}</time></dd></div>
                                <div><dt>有效游玩</dt><dd>{{ visit.drivingAt ? duration(visit.playSeconds) : '—' }}</dd></div>
                                <div class="visit-card-ip"><dt>访客 IP</dt><dd><code class="visit-ip">{{ visit.ip || '未获得' }}</code></dd></div>
                            </dl>
                        </article>
                    </div>
                    <footer class="visit-footer">
                        <small>游玩时长约每 30 秒记录一次</small>
                        <nav aria-label="访客日志分页">
                            <Button :disabled="busy || page === 0" @click="$emit('page', page - 1)">上一页</Button>
                            <span>第 {{ page + 1 }} 页</span>
                            <Button :disabled="busy || !report.hasMore" @click="$emit('page', page + 1)">下一页</Button>
                        </nav>
                    </footer>
                </template>
            </section>
        </template>
    </section>
</template>

<style scoped>
.visit-panel { min-width: 0; container-type: inline-size; }
.visit-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-bottom: 22px; }
.visit-metric { padding: 18px 20px 16px; }
.visit-metric:first-child { background: linear-gradient(135deg, #f6fbf7, #fff 76%); }
.visit-metric-label { display: flex; align-items: center; gap: 10px; }
.visit-metric-label h2 { margin: 0; font-size: 13px; color: var(--muted); font-weight: 700; }
.visit-metric-icon { width: 34px; height: 34px; display: grid; place-items: center; flex: none; color: var(--green); background: #e9f4eb; border-radius: 10px; }
.visit-metric-icon svg, .visit-refresh { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.visit-metric strong { display: block; margin-top: 10px; font-variant-numeric: tabular-nums; line-height: 1.1; font-size: 32px; letter-spacing: -.04em; font-weight: 760; }
.visit-metric strong.visit-metric-time { font-size: 25px; min-height: 35px; display: flex; align-items: center; letter-spacing: -.01em; }
.visit-metric p { margin: 6px 0 0; color: var(--muted); font-size: 12px; }
.visit-list { min-width: 0; overflow: hidden; }
.visit-list-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 18px 20px; }
.visit-list-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.visit-list-title h2 { margin: 0; font-size: 17px; }
.visit-list-title span { padding: 3px 8px; border-radius: 20px; background: #eef4ef; color: #405a48; font-size: 11px; white-space: nowrap; }
.visit-list-header p, .visit-empty p { color: var(--muted); font-size: 12px; line-height: 1.5; margin: 6px 0 0; }
.visit-refresh { margin-inline-end: 6px; }
.visit-table table { border-collapse: collapse; width: 100%; text-align: left; }
.visit-table tr > :first-child { padding-left: 20px; }
.visit-table tr > :last-child { padding-right: 20px; }
.visit-table th { background: #f4f7f4; font-size: 12px; font-weight: 700; color: #475d4e; border-block: 1px solid #e6ede7; padding: 11px 10px; white-space: nowrap; }
.visit-table td { padding: 13px 10px; font-size: 13px; border-bottom: 1px solid #eef2ee; }
.visit-table td time { white-space: nowrap; font-variant-numeric: tabular-nums; }
.visit-table tr:last-child td { border-bottom: 0; }
.visit-table tbody tr:hover { background: #fbfdfb; }
.visit-first-time { font-weight: 720; color: var(--ink); }
.visit-ip { font-size: 12px; overflow-wrap: anywhere; color: #35584a; background: #f2f6f3; padding: 3px 6px; border-radius: 5px; }
.visit-status, .visit-played { display: inline-block; padding: 3px 8px; border-radius: 20px; background: #f0f3f1; color: #52645a; font-size: 12px; white-space: nowrap; }
.visit-played { background: #eaf5eb; color: #235d40; }
.visit-footer { padding: 12px 20px; display: flex; flex-wrap: wrap; gap: 10px 14px; justify-content: space-between; align-items: center; border-top: 1px solid #e6ede7; }
.visit-footer :is(small, nav span) { color: var(--muted); font-size: 12px; }
.visit-footer nav { display: flex; align-items: center; gap: 10px; margin-left: auto; }
.visit-empty { border-top: 1px solid #e6ede7; padding: 26px 20px; display: grid; justify-items: center; gap: 4px; text-align: center; }
.visit-empty h3 { margin: 5px 0 0; font-size: 14px; }
.visit-cards { display: none; }
@container (max-width: 650px) {
    .visit-summary { gap: 8px; margin-bottom: 15px; }
    .visit-metric { padding: 12px; }
    .visit-metric-label { align-items: flex-start; flex-direction: column; gap: 6px; }
    .visit-metric-label h2 { font-size: 12px; line-height: 1.35; min-height: 32px; }
    .visit-metric strong { font-size: 24px; margin-top: 5px; }
    .visit-metric strong.visit-metric-time { font-size: 17px; min-height: 26px; }
    .visit-metric p { display: none; }
    .visit-list-header, .visit-footer { padding: 14px; }
    .visit-table { display: none; }
    .visit-cards { display: grid; }
    .visit-card { border-top: 1px solid #e6ede7; padding: 12px 14px; }
    .visit-card-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px; }
    .visit-card dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px 12px; margin: 9px 0 0; }
    .visit-card dt { font-size: 11px; color: var(--muted); }
    .visit-card dd { font-size: 12px; margin: 3px 0 0; overflow-wrap: anywhere; }
    .visit-card-ip { grid-column: 1 / -1; }
}
</style>
