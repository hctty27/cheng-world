// Only public information belongs here. Website metadata is rendered at build time.
const github = 'https://github.com/hctty27'
export const profile = {
    site: 'https://cw.hcsi.cc/',
    github,
    repository: github + '/cheng-world',
    name: 'Cheng',
    topics: {
        'zh-CN': [
            'Java\n服务端开发', 'Go\n网络服务', '游戏开发\n多人互动',
            '开发工具\n终端与远程连接', '户外徒步\n山野探索', '自驾旅行\n沿途风景'
        ],
        'zh-TW': [
            'Java\n後端開發', 'Go\n網路服務', '遊戲開發\n多人互動',
            '開發工具\n終端機與遠端連線', '戶外健行\n山野探索', '自駕旅行\n沿途風景'
        ],
        en: [
            'Java\nBackend development', 'Go\nNetwork services', 'Games\nMultiplayer',
            'Developer tools\nRemote terminals', 'Hiking\nMountain trails', 'Road trips\nScenic routes'
        ]
    }
}

const copy = {
    'zh-CN': {
        'site.title': '程的世界',
        'site.description': '我是程，Java 服务端开发工程师。开车逛逛我的 3D 世界，看看我写的程序和喜欢的户外活动。',
        'home.name': '程',
        'home.about': '我是{0}，一名 {1}。',
        'home.role': 'Java 服务端开发工程师',
        'home.explore': '我用 Java 和 Go 写服务，也做游戏和开发工具。离开键盘后，我喜欢去山里徒步，或是开车去看看远处的风景。',
        'home.careful': '这里的字母可以撞散。试试看，或者打开地图，去赛道跑一圈。',
        'map.career': '技术与兴趣'
    },
    'zh-TW': {
        'site.title': '程的世界',
        'site.description': '我是程，Java 後端工程師。開車逛逛我的 3D 世界，看看我寫的程式和喜歡的戶外活動。',
        'home.name': '程',
        'home.about': '我是{0}，一名 {1}。',
        'home.role': 'Java 後端工程師',
        'home.explore': '我用 Java 和 Go 寫服務，也做遊戲和開發工具。離開鍵盤後，我喜歡去山裡健行，或是開車去看看遠處的風景。',
        'home.careful': '這裡的字母可以撞散。試試看，或是開啟地圖，去賽道跑一圈。',
        'map.career': '技術與興趣'
    },
    en: {
        'site.title': 'Cheng’s World',
        'site.description': 'Explore Cheng’s 3D world by car, from Java and Go projects to hiking and road trips.',
        'home.name': profile.name,
        'home.about': 'I’m {0}, a {1}.',
        'home.role': 'Java backend engineer',
        'home.explore': 'I build services in Java and Go, along with games and developer tools. Away from the keyboard, I like hiking mountain trails and taking the scenic route on road trips.',
        'home.careful': 'Try knocking over the letters, or open the map and head to the racetrack.',
        'map.career': 'Skills & interests'
    }
}

export function profileMessages(language)
{
    const messages = copy[language]
    return { ...messages, 'home.title': messages['site.title'] }
}
