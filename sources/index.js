import './threejs-override.js'
import { Game } from './Game/Game.js'
import consoleLog from './data/consoleLog.js'

if(import.meta.env.VITE_LOG)
    console.log(
        ...consoleLog
    )

const startup = document.querySelector('.js-ultra-startup')
const startupMessage = startup.querySelector('p')
const retry = startup.querySelector('button')
retry.addEventListener('click', () => window.location.reload())

const game = new Game()
if(import.meta.env.VITE_GAME_PUBLIC) window.game = game
game.ready.catch(error =>
{
    console.error('Unable to start SU7 Ultra', error)
    startupMessage.textContent = game.i18n?.t('garage.ultraStartFailed') ?? 'SU7 Ultra 启动失败。请重试。'
    retry.textContent = game.i18n?.t('garage.retry') ?? '重试'
    retry.hidden = false
    startup.hidden = false
    retry.focus()
})
