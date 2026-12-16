import { defineStore } from 'pinia'

export const usePanel = defineStore('panel', {
    state: () => ({
        language: 'zh-CN',
        page: '',
        muted: false,
        quality: 0,
        online: false,
        renderer: '',
        view: 'overhead',
        ready: false,
        garage: { index: 0, current: '', action: 'garage.loading', message: '' }
    })
})

export const useTelemetry = defineStore('telemetry', {
    state: () => ({ speed: 0, height: 0, length: 0, chunks: 0, checkpoint: 0 })
})
