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
        headlightsMode: 0,
        headlightsAvailable: false,
        ready: false,
        garage: { index: 0, current: '', action: 'garage.loading', message: '' }
    })
})
