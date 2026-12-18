'use strict';
/* FUNTRO — tiny games, big fun. Static, no backend; scores live in localStorage. */

/* ---------- Pure logic (unit-tested in tests/logic.test.js) ---------- */
const GAMES = {
  tap:      { name: 'Tap Trap',      route: '/games/tap-trap' },
  reaction: { name: 'Reaction Rush', route: '/games/reaction-rush' },
  emoji:    { name: 'Emoji Decode',  route: '/games/emoji-decode' },
  quiz:     { name: 'Quick Quiz',    route: '/games/quick-quiz' },
};
const GAME_IDS = Object.keys(GAMES);
const storageKey = (game, kind) => 'funtro:v2:' + game + ':' + kind;
const routeIdFromPath = (path) => GAME_IDS.find((k) => GAMES[k].route === path) || null;

function parseChallenge(search) {
  const p = new URLSearchParams(search || '');
  const game = p.get('game');
  const score = Number(p.get('score'));
  if (!GAMES[game] || !Number.isFinite(score) || score < 0) return null;
  return { game, score: Math.floor(score) };
}
/* Share links go to a per-game static page (/challenge/<slug>.html) so chat
   apps show that game's own preview image; the page forwards the score. */
const challengeSlug = (game) => GAMES[game].route.split('/').pop();
function challengeUrl(origin, game, score) {
  return origin + '/challenge/' + challengeSlug(game) + '.html?score=' + Math.floor(score);
}
function reactionScore(ms) { return Math.max(0, 500 - Math.round(ms)); }
function tapScore(current, isTrap) { return isTrap ? Math.max(0, current - 2) : current + 1; }

/* Deterministic PRNG so Daily Challenge is the same for everyone on a given date. */
function seedFromString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(list, rand) {
  const out = list.slice();
  const r = rand || Math.random;
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function dateKey(d) {
  const x = d || new Date();
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
function dailyGameFor(dateStr) {
  return GAME_IDS[seedFromString('funtro-daily:' + dateStr) % GAME_IDS.length];
}
/* Streak: completing today's daily extends yesterday's streak, else restarts at 1. */
function nextStreak(prev, todayStr) {
  if (!prev || !prev.last) return { streak: 1, last: todayStr };
  if (prev.last === todayStr) return prev;
  const y = new Date(todayStr + 'T12:00:00');
  y.setDate(y.getDate() - 1);
  return { streak: prev.last === dateKey(y) ? (prev.streak || 0) + 1 : 1, last: todayStr };
}

const PUZZLES = [
  { q: '🌧️ + 🐱', a: ['Raining cats and dogs', 'Cat nap', 'Stormy night', 'Wet pet'], c: 0 },
  { q: '🧊 + ☕', a: ['Cold coffee', 'Ice breaker', 'Hot chocolate', 'Coffee time'], c: 1 },
  { q: '⭐ + 🐟', a: ['Starfish', 'Space travel', 'Night ocean', 'Fish tank'], c: 0 },
  { q: '🌙 + 🚶', a: ['Moonlight walk', 'Night shift', 'Sleepwalking', 'Space walk'], c: 0 },
  { q: '📚 + 🪱', a: ['Book club', 'Bookworm', 'Library card', 'Story time'], c: 1 },
  { q: '🔥 + 🪰', a: ['Firefly', 'Hot fly', 'Burning bug', 'Fire alarm'], c: 0 },
  { q: '🌻 + ☀️', a: ['Sunny day', 'Sunflower', 'Flower power', 'Morning garden'], c: 1 },
  { q: '🐝 + 🍯', a: ['Sweet bee', 'Honey pot', 'Busy bee', 'Bee hive'], c: 2 },
  { q: '❄️ + ⛄', a: ['Snowman', 'Winter coat', 'Cold day', 'Ice cube'], c: 0 },
  { q: '🎂 + 🎉', a: ['Party food', 'Birthday party', 'Sweet surprise', 'Cake shop'], c: 1 },
  { q: '🚀 + 🌕', a: ['Space trip', 'Moon landing', 'Rocket launch', 'Night sky'], c: 1 },
  { q: '🐢 + 🐇', a: ['Fast friends', 'Tortoise and hare', 'Slow race', 'Animal race'], c: 1 },
  { q: '🍎 + 📚', a: ['Fruit salad', 'School lunch', 'Apple for the teacher', 'Healthy reading'], c: 2 },
  { q: '💧 + 🌊', a: ['Waterfall', 'Ocean wave', 'Rainy sea', 'Deep water'], c: 1 },
  { q: '🦁 + 👑', a: ['King of the jungle', 'Lion crown', 'Royal zoo', 'Brave king'], c: 0 },
  { q: '🎸 + 🎤', a: ['Rock concert', 'Music lesson', 'Sing along', 'Guitar hero'], c: 0 },
  { q: '🧲 + ❤️', a: ['Love magnet', 'Attraction', 'Heart pull', 'Sweetheart'], c: 1 },
  { q: '⏰ + 💣', a: ['Alarm clock', 'Time bomb', 'Wake up', 'Deadline'], c: 1 },
  { q: '🌈 + 🍀', a: ['Lucky rainbow', 'Pot of gold', 'Colourful luck', 'Rainbow day'], c: 1 },
  { q: '🐘 + 🎪', a: ['Circus elephant', 'Big show', 'Jumbo party', 'Animal circus'], c: 0 },
  { q: '🍕 + 🎬', a: ['Pizza night', 'Movie snack', 'Dinner and a movie', 'Food film'], c: 2 },
  { q: '🔑 + ❤️', a: ['Key to my heart', 'Locked love', 'Heart key', 'Secret love'], c: 0 },
];
const QUESTIONS = [
  { q: 'Which planet is known as the Red Planet?', a: ['Venus', 'Mars', 'Jupiter', 'Mercury'], c: 1 },
  { q: 'How many sides does a hexagon have?', a: ['5', '6', '7', '8'], c: 1 },
  { q: 'Which ocean is the largest?', a: ['Atlantic', 'Indian', 'Pacific', 'Arctic'], c: 2 },
  { q: 'What is the capital of Japan?', a: ['Seoul', 'Tokyo', 'Kyoto', 'Osaka'], c: 1 },
  { q: 'Which animal is the largest mammal?', a: ['Elephant', 'Blue whale', 'Giraffe', 'Shark'], c: 1 },
  { q: 'How many minutes are in 2.5 hours?', a: ['120', '140', '150', '180'], c: 2 },
  { q: 'Which gas do plants absorb from the air?', a: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'], c: 2 },
  { q: 'What is 15% of 200?', a: ['20', '25', '30', '35'], c: 2 },
  { q: 'Which country has the largest population?', a: ['China', 'India', 'USA', 'Indonesia'], c: 1 },
  { q: 'Water boils at what temperature at sea level?', a: ['90°C', '95°C', '100°C', '110°C'], c: 2 },
  { q: 'Which instrument measures temperature?', a: ['Barometer', 'Thermometer', 'Altimeter', 'Hygrometer'], c: 1 },
  { q: 'How many continents are there?', a: ['5', '6', '7', '8'], c: 2 },
  { q: 'Which is the smallest prime number?', a: ['0', '1', '2', '3'], c: 2 },
  { q: 'What force keeps us on the ground?', a: ['Magnetism', 'Friction', 'Gravity', 'Inertia'], c: 2 },
  { q: 'Which bird cannot fly but swims?', a: ['Penguin', 'Owl', 'Eagle', 'Sparrow'], c: 0 },
  { q: 'What is the main language of Brazil?', a: ['Spanish', 'Portuguese', 'French', 'Italian'], c: 1 },
  { q: 'How many legs does a spider have?', a: ['6', '8', '10', '12'], c: 1 },
  { q: 'Which metal is liquid at room temperature?', a: ['Iron', 'Mercury', 'Copper', 'Aluminium'], c: 1 },
  { q: 'What is the square root of 144?', a: ['11', '12', '13', '14'], c: 1 },
  { q: 'Which organ pumps blood around the body?', a: ['Liver', 'Brain', 'Heart', 'Lung'], c: 2 },
  { q: 'The Great Wall is in which country?', a: ['Japan', 'China', 'Korea', 'Mongolia'], c: 1 },
  { q: 'How many days are in a leap year?', a: ['364', '365', '366', '367'], c: 2 },
  { q: 'Which vitamin does sunlight help the body make?', a: ['Vitamin A', 'Vitamin B', 'Vitamin C', 'Vitamin D'], c: 3 },
  { q: 'What do bees collect from flowers to make honey?', a: ['Pollen only', 'Nectar', 'Sap', 'Dew'], c: 1 },
  { q: 'Which is the longest river in the world?', a: ['Amazon', 'Nile', 'Yangtze', 'Mississippi'], c: 1 },
  { q: 'In computing, what does CPU stand for?', a: ['Central Processing Unit', 'Computer Personal Unit', 'Central Program Utility', 'Core Processing Utility'], c: 0 },
  { q: 'Which shape has three sides?', a: ['Square', 'Circle', 'Triangle', 'Pentagon'], c: 2 },
  { q: 'What is the freezing point of water?', a: ['0°C', '5°C', '-5°C', '10°C'], c: 0 },
  { q: 'Which country is home to the kangaroo?', a: ['India', 'Australia', 'Brazil', 'Kenya'], c: 1 },
  { q: 'How many colours are in a rainbow?', a: ['5', '6', '7', '8'], c: 2 },
  { q: 'Which planet is closest to the Sun?', a: ['Venus', 'Earth', 'Mercury', 'Mars'], c: 2 },
  { q: 'What is 9 × 8?', a: ['64', '72', '81', '56'], c: 1 },
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GAMES, GAME_IDS, storageKey, routeIdFromPath, parseChallenge, challengeUrl, challengeSlug, reactionScore, tapScore, seedFromString, mulberry32, shuffle, dateKey, dailyGameFor, nextStreak, PUZZLES, QUESTIONS };
}

/* ---------- Browser app ---------- */
if (typeof document !== 'undefined') {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const modal = $('#modal'), content = $('#gameContent'), toast = $('#toast');

  /* Arriving from a challenge page: /games/<slug>?score=<n> — show the
     "Beat <score>" strip inside that game only. */
  const routeChallenge = (() => {
    const id = routeIdFromPath(location.pathname);
    const raw = new URLSearchParams(location.search).get('score');
    const score = Number(raw);
    return id && raw !== null && Number.isFinite(score) && score >= 0
      ? { game: id, score: Math.floor(score) } : null;
  })();

  /* Timer registry: everything a game schedules is cleared on close/switch. */
  let timers = [], rafId = null, toastTimer = null;
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  const every = (fn, ms) => { const id = setInterval(fn, ms); timers.push(id); return id; };
  function clearTimers() {
    timers.forEach((id) => { clearTimeout(id); clearInterval(id); });
    timers = [];
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
  }

  const store = {
    get(game, kind) { return Number(localStorage.getItem(storageKey(game, kind)) || 0); },
    set(game, kind, v) { localStorage.setItem(storageKey(game, kind), String(v)); },
  };
  function totalPlays() { return GAME_IDS.reduce((n, g) => n + store.get(g, 'plays'), 0); }
  function stats() {
    $('#playedCount').textContent = totalPlays();
    const bests = GAME_IDS.map((g) => store.get(g, 'best'));
    $('#bestScore').textContent = Math.max(...bests) || '—';
    $('#year').textContent = new Date().getFullYear();
    GAME_IDS.forEach((g) => {
      const el = document.querySelector('[data-best="' + g + '"]');
      if (el) el.textContent = store.get(g, 'best') ? 'Best: ' + store.get(g, 'best') : 'Not played yet';
    });
    renderDaily();
  }
  function finish(game, score) {
    const plays = store.get(game, 'plays') + 1;
    const prevBest = store.get(game, 'best');
    const best = Math.max(prevBest, score);
    store.set(game, 'plays', plays);
    store.set(game, 'best', best);
    if (game === dailyGameFor(dateKey())) {
      const prev = JSON.parse(localStorage.getItem('funtro:v2:daily') || 'null');
      localStorage.setItem('funtro:v2:daily', JSON.stringify(nextStreak(prev, dateKey())));
    }
    stats();
    return { best, isBest: score > prevBest && prevBest > 0, first: prevBest === 0 };
  }
  function notify(s) {
    toast.textContent = s; toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }
  async function shareChallenge(game, score) {
    const url = challengeUrl(location.origin, game, score);
    const data = {
      title: 'FUNTRO Challenge',
      text: 'I scored ' + score + ' in ' + GAMES[game].name + ' on FUNTRO. Can you beat me?',
      url,
    };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.text + ' ' + url); notify('Challenge link copied!'); }
    } catch (e) { if (e.name !== 'AbortError') notify('Sharing is not available here.'); }
  }
  function endScreen(game, score, headline, detail) {
    const r = finish(game, score);
    shell(GAMES[game].name, 'Challenge complete!',
      '<h3>' + headline + '</h3><p>' + detail + '</p>' +
      '<p class="muted">' + (r.isBest ? 'New personal best! 🎉' : 'Your best: ' + r.best) + '</p>' +
      '<div class="end-actions"><button class="primary" id="shareScore">Share challenge ↗</button>' +
      '<button class="play inline" id="again">▶ Play again</button></div>');
    $('#shareScore').onclick = () => shareChallenge(game, score);
    $('#again').onclick = () => open(game);
  }

  const GAME_TIPS = {
    tap: ['🟢 Green means tap fast — every tap is +1', '🔴 Red is a trap — hands off or lose 2', '⏱ You have 15 seconds. Beat your best!'],
    reaction: ['🟢 Wait for green, then tap instantly', '🚫 Tap too early and the round resets', '⚡ The faster you tap, the higher you score'],
    emoji: ['🤔 Each emoji clue hides a phrase', '🎬 Think movies, sayings and everyday things', '🏆 5 puzzles — a perfect score is 5 / 5'],
    quiz: ['🧠 5 quick questions, no timer pressure', '✅ Only one answer is correct', '🏆 Get all 5 right for a perfect score'],
  };
  function gameInfo(game) {
    const best = store.get(game, 'best');
    const plays = store.get(game, 'plays');
    const bestHtml = best
      ? '<strong>' + best + '</strong><small>Your best · ' + plays + (plays === 1 ? ' play' : ' plays') + '</small>'
      : '<strong>—</strong><small>No score yet — set one!</small>';
    return '<div class="game-info"><div class="info-best"><span class="info-ico">🏆</span><div>' + bestHtml + '</div></div>' +
      '<div class="info-how"><p class="info-title">How to play</p><ul>' +
      GAME_TIPS[game].map((t) => '<li>' + t + '</li>').join('') + '</ul></div></div>';
  }
  function shell(title, desc, html, game) {
    const strip = game && routeChallenge && routeChallenge.game === game
      ? '<p class="challenge-strip">⚔️ Challenge: beat <b>' + routeChallenge.score + '</b> in ' + GAMES[game].name + '!</p>'
      : '';
    content.innerHTML = '<a class="back-home" href="/" data-back>← All games</a><p class="eyebrow">FUNTRO GAME</p><h2 id="gameTitle">' + title + '</h2><p class="muted">' + desc + '</p>' + strip + '<div class="game-stage">' + html + '</div>' +
      (game ? gameInfo(game) : '');
  }
  function open(id) {
    clearTimers();
    document.body.classList.toggle('game-page', !!routeIdFromPath(location.pathname));
    modal.hidden = false;
    document.body.style.overflow = document.body.classList.contains('game-page') ? 'auto' : 'hidden';
    ({ tap: tapGame, reaction: reactionGame, emoji: () => questionGame('emoji'), quiz: () => questionGame('quiz') }[id] || tapGame)();
    document.title = (GAMES[id] ? GAMES[id].name : 'Game') + ' | FUNTRO';
  }
  function close() {
    clearTimers();
    modal.hidden = true;
    document.body.style.overflow = '';
    content.innerHTML = '';
    document.title = 'FUNTRO — Tiny Games, Big Fun';
  }
  function navigateHome() {
    history.pushState({}, '', '/');
    document.body.classList.remove('game-page');
    close();
  }
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-open]');
    if (link) { e.preventDefault(); history.pushState({}, '', GAMES[link.dataset.open].route); open(link.dataset.open); }
    if (e.target.closest('[data-back]')) { e.preventDefault(); navigateHome(); }
  });
  window.addEventListener('popstate', () => {
    const id = routeIdFromPath(location.pathname);
    if (id) { document.body.classList.add('game-page'); open(id); }
    else { document.body.classList.remove('game-page'); close(); }
  });
  $$('[data-close]').forEach((b) => b.addEventListener('click', () =>
    document.body.classList.contains('game-page') ? navigateHome() : close()));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) navigateHome();
  });

  /* Tap Trap: the target visibly turns red (trap) or green — wait out the red. */
  function tapGame() {
    let score = 0, active = false, isTrap = false, endAt = 0;
    shell('Tap Trap', 'Tap the target while it is GREEN (+1). When it turns RED it is a trap — do not tap (−2). 15 seconds.',
      '<p class="scorebar"><span class="pill">⏱ <b id="left">15</b>s</span><span class="pill">⭐ Score <b id="score">0</b></span></p>' +
      '<button class="big-btn tap-target" id="target">Start game</button>' +
      '<p class="muted" id="hint">Tap start when ready.</p>', 'tap');
    const btn = $('#target');
    function flip() {
      if (!active) return;
      isTrap = Math.random() < 0.35;
      btn.classList.toggle('go', !isTrap);
      btn.classList.toggle('trap', isTrap);
      btn.textContent = isTrap ? '⛔ TRAP' : 'TAP!';
      btn.style.transform = 'translateX(' + Math.round(Math.random() * 80 - 40) + 'px)';
      later(flip, isTrap ? 650 + Math.random() * 500 : 800 + Math.random() * 700);
    }
    function tick() {
      if (!active) return;
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const el = $('#left'); if (el) el.textContent = left;
      if (!left) {
        active = false; clearTimers();
        endScreen('tap', score, 'Time up! Score: ' + score, 'Green taps +1, red traps −2.');
        return;
      }
      rafId = requestAnimationFrame(tick);
    }
    btn.onclick = () => {
      if (!active) {
        score = 0; active = true; endAt = Date.now() + 15000;
        $('#score').textContent = '0';
        flip(); tick();
      } else {
        score = tapScore(score, isTrap);
        $('#score').textContent = score;
        $('#hint').textContent = isTrap ? 'Trap! −2' : 'Nice tap! +1';
      }
    };
  }

  function reactionGame() {
    shell('Reaction Rush', 'Wait until the screen turns green, then tap as fast as possible.',
      '<p id="reactionMsg">Press start. Stay ready…</p><button class="big-btn" id="reactionBtn">Start</button>', 'reaction');
    let state = 'idle', start = 0;
    const b = $('#reactionBtn');
    b.onclick = () => {
      if (state === 'idle') {
        state = 'wait'; b.textContent = 'Wait for green…'; b.classList.remove('go');
        $('#reactionMsg').textContent = 'Not yet!';
        later(() => {
          state = 'go'; start = performance.now();
          b.textContent = 'TAP NOW!'; b.classList.add('go');
          $('#reactionMsg').textContent = 'GO!';
        }, 1200 + Math.random() * 2600);
      } else if (state === 'wait') {
        clearTimers(); state = 'idle';
        $('#reactionMsg').textContent = 'Too soon! Try again.';
        b.textContent = 'Start';
      } else if (state === 'go') {
        const ms = Math.round(performance.now() - start);
        state = 'idle';
        endScreen('reaction', reactionScore(ms), ms + ' ms', 'Score: ' + reactionScore(ms) + ' (faster = higher).');
      }
    };
  }

  function questionGame(kind) {
    const pool = kind === 'emoji' ? PUZZLES : QUESTIONS;
    const list = shuffle(pool).slice(0, 5);
    let i = 0, score = 0;
    function render() {
      if (i >= list.length) {
        endScreen(kind, score, score + ' / ' + list.length,
          score === list.length ? 'Perfect score! 🎉' : 'Nice try — play again to beat it.');
        return;
      }
      const q = list[i];
      shell(kind === 'emoji' ? 'Decode the emojis' : 'Question ' + (i + 1) + ' of ' + list.length,
        'Score: ' + score,
        '<h3>' + q.q + '</h3><div class="answers">' +
        q.a.map((a, n) => '<button data-answer="' + n + '">' + a + '</button>').join('') +
        '</div><p class="muted" id="feedback">Choose your answer.</p>', i === 0 ? kind : null);
      $$('[data-answer]').forEach((b) => b.onclick = () => {
        const correct = Number(b.dataset.answer) === q.c;
        if (correct) score++;
        $$('[data-answer]').forEach((x) => x.disabled = true);
        $('#feedback').textContent = correct ? 'Correct! ✓' : 'Not quite. Correct: ' + q.a[q.c];
        later(() => { i++; render(); }, 750);
      });
    }
    render();
  }

  /* Daily Challenge + streak */
  function renderDaily() {
    const el = $('#dailyChallenge');
    if (!el) return;
    const today = dateKey();
    const game = dailyGameFor(today);
    const saved = JSON.parse(localStorage.getItem('funtro:v2:daily') || 'null');
    const doneToday = saved && saved.last === today;
    const streak = saved ? saved.streak || 0 : 0;
    el.innerHTML = '<div><p class="eyebrow">DAILY CHALLENGE</p>' +
      '<h2>' + GAMES[game].name + '</h2>' +
      '<p>' + (doneToday ? 'Done today ✓ Come back tomorrow.' : 'Today\'s game for everyone. Finish it to keep your streak.') +
      (streak ? ' 🔥 ' + streak + '-day streak' : '') + '</p></div>' +
      '<a class="primary daily-play" href="' + GAMES[game].route + '" data-open="' + game + '">' +
      (doneToday ? 'Play again' : 'Play today\'s challenge') + ' ↗</a>';
  }

  /* Challenge landing banner */
  function renderChallenge() {
    const c = parseChallenge(location.search);
    const el = $('#challengeBanner');
    if (!c || !el) return;
    el.hidden = false;
    el.innerHTML = '<div><p class="eyebrow">CHALLENGE</p><h2>Beat ' + c.score + ' in ' + GAMES[c.game].name + '!</h2>' +
      '<p>A friend scored ' + c.score + '. Think you can do better?</p></div>' +
      '<a class="primary daily-play" href="' + GAMES[c.game].route + '" data-open="' + c.game + '">Accept challenge ↗</a>';
  }

  /* Search + filters */
  $('#search').addEventListener('input', filter);
  let category = 'all';
  $$('.filter').forEach((b) => b.onclick = () => {
    $$('.filter').forEach((x) => x.classList.remove('active'));
    b.classList.add('active'); category = b.dataset.filter; filter();
  });
  function filter() {
    const q = $('#search').value.toLowerCase();
    let visible = 0;
    $$('.game-card').forEach((c) => {
      const show = c.textContent.toLowerCase().includes(q) && (category === 'all' || c.dataset.tags.includes(category));
      c.hidden = !show; if (show) visible++;
    });
    $('#emptyState').hidden = visible !== 0;
  }
  $('#shareBtn').onclick = async () => {
    const data = { title: 'FUNTRO — Tiny Games, Big Fun', text: 'Take a quick break and challenge yourself with FUNTRO!', url: location.origin + '/' };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); notify('Link copied — share it with a friend!'); }
    } catch (e) { if (e.name !== 'AbortError') notify('Sharing is not available here.'); }
  };

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
  renderChallenge();
  stats();
  const initialRoute = routeIdFromPath(location.pathname);
  if (initialRoute) open(initialRoute);
}
