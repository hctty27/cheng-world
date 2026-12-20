import { Events } from './Events.js'
import simplified from '../locales/zh-CN.js'
import traditional from '../locales/zh-TW.js'
import english from '../locales/en.js'

const locales = new Map([ [ 'zh-CN', simplified ], [ 'zh-TW', traditional ], [ 'en', english ] ])
const storageKey = 'cheng-world.language'

export function translate(language, key)
{
    return locales.get(language)?.[key] || simplified[key] || key
}

export class I18n
{
    constructor()
    {
        this.events = new Events()
        let saved
        try { saved = localStorage.getItem(storageKey) }
        catch { /* Storage may be disabled. */ }
        this.language = locales.has(saved) ? saved : 'zh-CN'
        this.render()
    }

    t(key)
    {
        return this.showcaseProfile?.[this.language]?.[key] || translate(this.language, key)
    }

    setShowcaseProfile(messages)
    {
        if(!messages) return
        this.showcaseProfile = messages
        this.render()
        this.events.trigger('change', [this.language])
    }

    setLanguage(language)
    {
        if(!locales.has(language) || this.language === language)
            return

        this.language = language
        try { localStorage.setItem(storageKey, language) }
        catch { /* Keep the selection for this session. */ }
        this.render()
        this.events.trigger('change', [ language ])
    }

    // Numbered slots reuse links, keycaps, icons and live score elements.
    // Locale strings are always inserted as text, never parsed as HTML.
    bind(element, key)
    {
        element.dataset.i18n = key
        const text = this.t(key)
        if(!element.childElementCount)
        {
            element.textContent = text
            return
        }

        const children = Array.from(element.children)
        const parts = text.split(/\{(\d+)\}/)
        element.replaceChildren(...parts.map((part, index) =>
            index % 2 ? children[Number(part)] : part
        ))
    }

    render(root = document)
    {
        if(root === document)
        {
            document.documentElement.lang = this.language
            for(const tag of document.querySelectorAll('meta[name="description"]'))
                tag.content = this.t('site.description')
        }

        for(const element of root.querySelectorAll('[data-i18n]'))
            this.bind(element, element.dataset.i18n)

        for(const element of root.querySelectorAll('[data-i18n-placeholder]'))
            element.placeholder = this.t(element.dataset.i18nPlaceholder)

        for(const element of root.querySelectorAll('[data-i18n-label]'))
            element.setAttribute('aria-label', this.t(element.dataset.i18nLabel))
    }
}
