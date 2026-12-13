// Entry point
import { Game } from './game/game.js';

const fill = document.getElementById('load-fill'), text = document.getElementById('load-text');
const game = new Game();
game.boot((f, msg) => { fill.style.width = `${Math.round(f * 100)}%`; if (msg) text.textContent = msg; })
  .then(() => { const l = document.getElementById('loading'); l.style.opacity = 0; setTimeout(() => l.remove(), 700); })
  .catch(e => { console.error(e); text.textContent = 'שגיאה בטעינה: ' + e.message; });
