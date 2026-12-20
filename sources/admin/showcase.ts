export const showcaseLanguages = {'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English'} as const
export type ShowcaseLanguage = keyof typeof showcaseLanguages
export type ShowcaseProfile = { name: string; role: string; intro: string; careerTitle: string }
export type ShowcaseSocial = { name: string; url: string; slot: number; visible: boolean }
export type ShowcaseLab = { id: string; title: string; description: string; url: string; cover: string; visible: boolean }
export type Showcase = {
    profile: Record<ShowcaseLanguage, ShowcaseProfile>;
    social: ShowcaseSocial[];
    lab: ShowcaseLab[];
}
export type ShowcaseDraft = { revision: number; content: Showcase; published: boolean }
