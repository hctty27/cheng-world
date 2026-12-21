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
function date(value: string | null) { return value ? dates.format(new Date(value)) : '未开始' }
function duration(seconds: number) {
    if (seconds <= 0) return '不足 30 秒或未开始'
    const mins = Math.floor(seconds / 60)
    return mins > 0 ? `${mins} 分 ${seconds % 60} 秒` : `${seconds} 秒`
}
</script>

<template>
    <section aria-label="访客日志">
        <div v-if="!report" class="surface empty">
            <p v-if="busy">正在载入访客日志…</p>
            <Button v-else @click="$emit('page', 0)">重新载入</Button>
        </div>
        <template v-else>
            <div class="visit-summary">
                <div class="surface project"><p>今日访客</p><strong>{{ report.todayVisitors }}</strong></div>
                <div class="surface project"><p>今日开始驾驶</p><strong>{{ report.todayDrivers }}</strong></div>
                <div class="surface project"><p>游玩时长中位数</p><strong>{{ report.todayDrivers ? duration(report.medianSeconds) : '—' }}</strong></div>
            </div>
            <div class="surface project visit-list">
                <header class="project-head">
                    <h2>最近访问</h2>
                    <Button :disabled="busy" @click="$emit('page', page)">刷新</Button>
                </header>
                <p class="visit-note">北京时间 · 明细保留 30 天 · 仅管理员可见完整 IP。游玩时长约每 30 秒更新。</p>
                <p v-if="report.rows.length === 0" class="empty">暂无访问记录</p>
                <div v-else class="visit-table">
                    <table>
                        <thead><tr><th>进入网站</th><th>开始驾驶</th><th>最后活跃</th><th>有效游玩</th><th>访客 IP</th></tr></thead>
                        <tbody>
                            <tr v-for="visit in report.rows" :key="visit.id">
                                <td><time :datetime="visit.openedAt">{{ date(visit.openedAt) }}</time></td>
                                <td><time v-if="visit.drivingAt" :datetime="visit.drivingAt">{{ date(visit.drivingAt) }}</time><span v-else>未开始</span></td>
                                <td><time :datetime="visit.lastSeenAt">{{ date(visit.lastSeenAt) }}</time></td>
                                <td>{{ visit.drivingAt ? duration(visit.playSeconds) : '—' }}</td>
                                <td><code>{{ visit.ip || '未获得' }}</code></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <div class="pager">
                    <Button :disabled="busy || page === 0" @click="$emit('page', page - 1)">上一页</Button>
                    <span>第 {{ page + 1 }} 页</span>
                    <Button :disabled="busy || !report.hasMore" @click="$emit('page', page + 1)">下一页</Button>
                </div>
            </div>
        </template>
    </section>
</template>
