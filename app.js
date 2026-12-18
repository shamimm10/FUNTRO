'use strict';
/* FUNTRO — tiny games, big fun. Static, no backend; scores live in localStorage. */

/* ---------- Pure logic (unit-tested in tests/logic.test.js) ---------- */
const GAMES = {
  tap:      { name: 'Tap Trap',      route: '/games/tap-trap' },
  reaction: { name: 'Reaction Rush', route: '/games/reaction-rush' },
  emoji:    { name: 'Emoji Decode',  route: '/games/emoji-decode' },
  quiz:     { name: 'Quick Quiz',    route: '/games/quick-quiz' },
  memory:   { name: 'Memory Match',  route: '/games/memory-match' },
  color:    { name: 'Color Rush',    route: '/games/color-rush' },
  number:   { name: 'Number Rush',   route: '/games/number-rush' },
  aim:      { name: 'Aim Trainer',   route: '/games/aim-trainer' },
  whack:    { name: 'Whack-a-Mole',  route: '/games/whack-a-mole' },
  math:     { name: 'Math Rush',     route: '/games/math-rush' },
};
/* Plausible score ceilings — shared by client and the leaderboard API. */
const SCORE_MAX = { tap: 60, reaction: 500, emoji: 5, quiz: 5, memory: 1000, color: 600, number: 1000, aim: 600, whack: 600, math: 600 };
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
/* Memory Match: 6 pairs. Faster + fewer flips = higher. */
function memoryScore(seconds, moves) {
  return Math.max(0, Math.min(1000, 1000 - Math.round(seconds) * 10 - moves * 5));
}
/* Number Rush: tap 1..20 in order. Faster = higher. */
function numberScore(seconds) {
  return Math.max(0, Math.min(1000, 1000 - Math.round(seconds) * 20));
}
/* Color Rush (Stroop): +10 correct ink colour, −5 wrong, floor 0. */
function colorScore(current, correct) { return correct ? current + 10 : Math.max(0, current - 5); }
const COLORS = [
  { name: 'RED', hex: '#ff4d5e' }, { name: 'BLUE', hex: '#3da9fc' },
  { name: 'GREEN', hex: '#3ddc84' }, { name: 'YELLOW', hex: '#ffd23d' },
  { name: 'PURPLE', hex: '#9b5cff' }, { name: 'ORANGE', hex: '#ff9a3d' },
];
/* One Stroop round: a word shown in a (usually different) ink colour.
   options = the ink choices to tap; answer = index of the ink colour. */
function stroopRound(rand) {
  const r = rand || Math.random;
  const word = Math.floor(r() * COLORS.length);
  let ink = Math.floor(r() * COLORS.length);
  if (r() < 0.8 && ink === word) ink = (ink + 1 + Math.floor(r() * (COLORS.length - 1))) % COLORS.length;
  const others = shuffle(COLORS.map((_, i) => i).filter((i) => i !== ink), r).slice(0, 3);
  const options = shuffle([ink, ...others], r);
  return { word, ink, options, answer: options.indexOf(ink) };
}
const MEMORY_FACES = ['🍎', '🚀', '🐶', '🎸', '🌈', '⚽'];
function memoryDeck(rand) { return shuffle([...MEMORY_FACES, ...MEMORY_FACES], rand); }

/* ---------- Viral loop: levels, near-miss, combo ---------- */
/* Level from score as a share of the game's ceiling: 1..10. */
function levelFor(game, score) {
  const max = SCORE_MAX[game] || 100;
  return Math.max(1, Math.min(10, 1 + Math.floor((score / max) * 10)));
}
const LEVEL_NAMES = ['Beginner', 'Rookie', 'Player', 'Challenger', 'Pro', 'Expert', 'Master', 'Champion', 'Legend', 'GOAT'];
function levelName(level) { return LEVEL_NAMES[Math.max(1, Math.min(10, level)) - 1]; }
/* The hook line at game end: how close you were. */
function nearMiss(score, best, challengeScore) {
  if (challengeScore != null && score > challengeScore) return '⚔️ You beat the challenge score of ' + challengeScore + '!';
  if (challengeScore != null && score === challengeScore) return '⚔️ So close — tied at ' + score + '! One more try?';
  if (challengeScore != null) return '⚔️ Only ' + (challengeScore - score + 1) + ' more points to beat the challenge!';
  if (best > 0 && score < best) return '🔥 Only ' + (best - score + 1) + ' more points to beat your best!';
  if (best > 0 && score === best) return '🔥 You tied your best — one more try to break it!';
  return '';
}
/* Combo: every 5 correct in a row earns a bonus. */
function comboBonus(streak) { return streak > 0 && streak % 5 === 0 ? 25 : 0; }

/* ---------- Achievements (localStorage) ---------- */
const ACHIEVEMENTS = [
  { id: 'first-game',   icon: '🎮', name: 'First Play',      desc: 'Play your first game' },
  { id: 'play-10',      icon: '🔥', name: 'Getting Warm',    desc: 'Play 10 games' },
  { id: 'play-50',      icon: '🏅', name: 'FUNTRO Regular',  desc: 'Play 50 games' },
  { id: 'all-games',    icon: '🌈', name: 'Explorer',        desc: 'Play all 10 games' },
  { id: 'streak-3',     icon: '📅', name: '3-Day Streak',    desc: 'Daily Challenge 3 days in a row' },
  { id: 'streak-7',     icon: '👑', name: 'Week Warrior',    desc: 'Daily Challenge 7 days in a row' },
  { id: 'perfect',      icon: '💯', name: 'Perfect Score',   desc: 'Score 5/5 in Quiz or Emoji Decode' },
  { id: 'tap-25',       icon: '👆', name: 'Tap Master',      desc: 'Score 25+ in Tap Trap' },
  { id: 'fast-finger',  icon: '⚡', name: 'Fast Finger',     desc: 'Score 300+ in Reaction Rush' },
  { id: 'memory-pro',   icon: '🧠', name: 'Memory Pro',      desc: 'Score 700+ in Memory Match' },
];
/* Pure check: given a snapshot of progress, which achievement ids are earned? */
function earnedAchievements(s) {
  const out = [];
  if (s.totalPlays >= 1) out.push('first-game');
  if (s.totalPlays >= 10) out.push('play-10');
  if (s.totalPlays >= 50) out.push('play-50');
  if (s.gamesPlayed >= GAME_IDS.length) out.push('all-games');
  if (s.streak >= 3) out.push('streak-3');
  if (s.streak >= 7) out.push('streak-7');
  if (s.best.quiz >= 5 || s.best.emoji >= 5) out.push('perfect');
  if (s.best.tap >= 25) out.push('tap-25');
  if (s.best.reaction >= 300) out.push('fast-finger');
  if (s.best.memory >= 700) out.push('memory-pro');
  return out;
}

/* ---------- Leaderboard validation (shared rules with the API) ---------- */
function validLeaderboardEntry(game, name, score) {
  if (!GAMES[game]) return 'Unknown game';
  if (typeof name !== 'string') return 'Name required';
  const clean = name.trim();
  if (clean.length < 2 || clean.length > 16) return 'Name must be 2–16 characters';
  if (!/^[\p{L}\p{M}\p{N} _.\-]+$/u.test(clean)) return 'Name has invalid characters';
  if (!Number.isInteger(score) || score <= 0 || score > SCORE_MAX[game]) return 'Score out of range';
  return null;
}
function cleanName(name) { return String(name).trim().replace(/\s+/g, ' '); }
/* Keep each player's best score only, sorted high → low, capped. */
function rankEntries(entries, cap) {
  const best = new Map();
  for (const e of entries) {
    const key = e.name.toLowerCase();
    if (!best.has(key) || e.score > best.get(key).score) best.set(key, e);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, cap || 50);
}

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
  { q: '🦋 + 🌸', a: ['Butterfly garden', 'Spring day', 'Flower fly', 'Pretty wings'], c: 0 },
  { q: '🍯 + 🌙', a: ['Sweet dreams', 'Honeymoon', 'Night snack', 'Moon honey'], c: 1 },
  { q: '🎧 + 🎵', a: ['Music lover', 'Headphones', 'DJ night', 'Song time'], c: 0 },
  { q: '🏖️ + 🍹', a: ['Beach party', 'Summer holiday', 'Cold drink', 'Sea view'], c: 1 },
  { q: '🐧 + ❄️', a: ['Cold bird', 'Penguin in snow', 'Winter swim', 'Ice bird'], c: 1 },
  { q: '🔥 + 🧊', a: ['Fire and ice', 'Hot cold', 'Steam', 'Melting'], c: 0 },
  { q: '📱 + 💬', a: ['Phone call', 'Texting', 'Chat app', 'Mobile talk'], c: 1 },
  { q: '🌍 + 🌱', a: ['Green planet', 'Earth day', 'Save nature', 'World garden'], c: 2 },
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
  { q: 'Which is the largest desert in the world?', a: ['Sahara', 'Gobi', 'Antarctic desert', 'Arabian'], c: 2 },
  { q: 'How many players are on a football team on the field?', a: ['9', '10', '11', '12'], c: 2 },
  { q: 'Which gas do humans need to breathe?', a: ['Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen'], c: 1 },
  { q: 'What is the capital of Canada?', a: ['Toronto', 'Ottawa', 'Vancouver', 'Montreal'], c: 1 },
  { q: 'Which animal is known as man\'s best friend?', a: ['Cat', 'Horse', 'Dog', 'Parrot'], c: 2 },
  { q: 'How many hours are in 3 days?', a: ['48', '60', '72', '96'], c: 2 },
  { q: 'Which fruit keeps the doctor away, in the saying?', a: ['Banana', 'Apple', 'Mango', 'Grape'], c: 1 },
  { q: 'What is H2O commonly known as?', a: ['Salt', 'Oxygen', 'Water', 'Hydrogen'], c: 2 },
  { q: 'Which continent is the Sahara Desert on?', a: ['Asia', 'Australia', 'Africa', 'South America'], c: 2 },
  { q: 'How many sides does a triangle have?', a: ['2', '3', '4', '5'], c: 1 },
  { q: 'Which is the fastest land animal?', a: ['Lion', 'Horse', 'Cheetah', 'Deer'], c: 2 },
  { q: 'What colour do you get by mixing blue and yellow paint?', a: ['Purple', 'Green', 'Orange', 'Brown'], c: 1 },
  { q: 'Which month has 28 days in a common year?', a: ['January', 'February', 'March', 'April'], c: 1 },
  { q: 'What is the main ingredient in guacamole?', a: ['Tomato', 'Avocado', 'Onion', 'Pepper'], c: 1 },
  { q: 'Which planet is known for its rings?', a: ['Mars', 'Venus', 'Saturn', 'Mercury'], c: 2 },
  { q: 'How many letters are in the English alphabet?', a: ['24', '25', '26', '27'], c: 2 },
  { q: 'Which organ helps you breathe?', a: ['Heart', 'Lungs', 'Liver', 'Kidney'], c: 1 },
  { q: 'What is 100 divided by 4?', a: ['20', '25', '30', '40'], c: 1 },
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { GAMES, GAME_IDS, SCORE_MAX, storageKey, routeIdFromPath, parseChallenge, challengeUrl, challengeSlug, reactionScore, tapScore, memoryScore, numberScore, colorScore, COLORS, stroopRound, MEMORY_FACES, memoryDeck, ACHIEVEMENTS, earnedAchievements, validLeaderboardEntry, cleanName, rankEntries, seedFromString, mulberry32, shuffle, dateKey, dailyGameFor, nextStreak, PUZZLES, QUESTIONS, levelFor, levelName, nearMiss, comboBonus };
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
  /* Friend duel: /games/<slug>?duel=<id> — host score waits in KV. */
  const routeDuelId = new URLSearchParams(location.search).get('duel');
  let routeDuel = null;
  if (routeDuelId && /^[a-z0-9]{8}$/.test(routeDuelId)) {
    fetch('/api/duel?id=' + routeDuelId).then((r) => r.ok ? r.json() : null)
      .then((d) => { routeDuel = d; }).catch(() => {});
  }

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
  /* ---------- Sound (WebAudio, no files) + vibration ---------- */
  let audioCtx = null;
  const muted = () => localStorage.getItem('funtro:v2:muted') === '1';
  function beep(freq, dur, delay) {
    if (muted()) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t = audioCtx.currentTime + (delay || 0);
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) { /* sound is a bonus, never break the game */ }
  }
  function sfx(kind) {
    if (kind === 'tap') beep(660, 0.07);
    else if (kind === 'good') { beep(880, 0.09); beep(1320, 0.12, 0.08); }
    else if (kind === 'bad') beep(180, 0.18);
    else if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.16, i * 0.11));
    else if (kind === 'flip') beep(440, 0.06);
  }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
  function renderMute() {
    const b = $('#muteBtn');
    if (b) { b.textContent = muted() ? '🔇' : '🔊'; b.setAttribute('aria-label', muted() ? 'Unmute sound' : 'Mute sound'); }
  }

  /* ---------- Achievements ---------- */
  function progressSnapshot() {
    const best = {};
    GAME_IDS.forEach((g) => { best[g] = store.get(g, 'best'); });
    const daily = JSON.parse(localStorage.getItem('funtro:v2:daily') || 'null');
    return {
      totalPlays: totalPlays(),
      gamesPlayed: GAME_IDS.filter((g) => store.get(g, 'plays') > 0).length,
      streak: daily ? daily.streak || 0 : 0,
      best,
    };
  }
  function checkAchievements() {
    const have = new Set(JSON.parse(localStorage.getItem('funtro:v2:achievements') || '[]'));
    const earned = earnedAchievements(progressSnapshot());
    const fresh = earned.filter((id) => !have.has(id));
    if (fresh.length) {
      localStorage.setItem('funtro:v2:achievements', JSON.stringify([...have, ...fresh]));
      const a = ACHIEVEMENTS.find((x) => x.id === fresh[0]);
      if (a) { notify('🏆 Achievement unlocked: ' + a.name + '!'); sfx('win'); buzz(60); }
    }
    renderAchievements();
    return fresh;
  }
  function renderAchievements() {
    const el = $('#achievements');
    if (!el) return;
    const have = new Set(JSON.parse(localStorage.getItem('funtro:v2:achievements') || '[]'));
    el.innerHTML = ACHIEVEMENTS.map((a) => {
      const got = have.has(a.id);
      return '<div class="badge' + (got ? ' got' : '') + '" title="' + a.desc + '">' +
        '<span class="badge-ico">' + (got ? a.icon : '🔒') + '</span>' +
        '<strong>' + a.name + '</strong><small>' + a.desc + '</small></div>';
    }).join('');
    const count = $('#badgeCount');
    if (count) count.textContent = have.size + ' / ' + ACHIEVEMENTS.length + ' unlocked';
  }

  /* ---------- Leaderboard (Cloudflare Pages Function + KV) ----------
     Graceful: if the API is not deployed yet, games still work and the
     board shows a friendly message instead of an error. */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function fetchBoard(game) {
    const r = await fetch('/api/leaderboard?game=' + encodeURIComponent(game));
    if (!r.ok) throw new Error('board unavailable');
    return (await r.json()).entries || [];
  }
  function boardHtml(entries, highlight) {
    if (!entries.length) return '<p class="muted">No scores yet — be the first! 🏆</p>';
    const medals = ['🥇', '🥈', '🥉'];
    return '<ol class="board">' + entries.slice(0, 10).map((e, i) =>
      '<li' + (highlight && e.name.toLowerCase() === highlight.toLowerCase() ? ' class="me"' : '') + '>' +
      '<span class="rank">' + (medals[i] || (i + 1) + '.') + '</span>' +
      '<span class="bname">' + esc(e.name) + '</span><b>' + e.score + '</b></li>').join('') + '</ol>';
  }
  let boardGame = 'tap';
  async function renderBoard() {
    const el = $('#boardList');
    if (!el) return;
    $$('#boardTabs .filter').forEach((b) => b.classList.toggle('active', b.dataset.board === boardGame));
    el.innerHTML = '<p class="muted">Loading…</p>';
    try { el.innerHTML = boardHtml(await fetchBoard(boardGame)); }
    catch (e) { el.innerHTML = '<p class="muted">Leaderboard is warming up — play now, scores will count soon! 🏆</p>'; }
  }
  function leaderboardBlock(game, score) {
    const savedName = localStorage.getItem('funtro:v2:name') || '';
    return '<div class="lb"><p class="info-title">🌍 Global leaderboard — ' + GAMES[game].name + '</p>' +
      '<div class="lb-submit"><input id="lbName" maxlength="16" placeholder="Your name" value="' + esc(savedName) + '" aria-label="Your name for the leaderboard">' +
      '<button class="primary" id="lbSubmit">Submit ' + score + '</button></div>' +
      '<div id="lbList"><p class="muted">Loading…</p></div></div>';
  }
  function wireLeaderboard(game, score) {
    const list = $('#lbList'), btn = $('#lbSubmit'), input = $('#lbName');
    if (!list) return;
    fetchBoard(game).then((e) => { list.innerHTML = boardHtml(e); })
      .catch(() => { list.innerHTML = '<p class="muted">Leaderboard is warming up — your score is saved on this device.</p>'; if (btn) btn.disabled = true; });
    if (!btn) return;
    btn.onclick = async () => {
      const name = cleanName(input.value || '');
      const err = validLeaderboardEntry(game, name, score);
      if (err) { notify(err); return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      try {
        const r = await fetch('/api/leaderboard', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ game, name, score }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Could not submit');
        localStorage.setItem('funtro:v2:name', name);
        list.innerHTML = boardHtml(data.entries || [], name);
        btn.textContent = 'Submitted ✓';
        notify('Score on the leaderboard! 🏆'); sfx('win');
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Submit ' + score;
        notify(e.message || 'Could not submit — try again.');
      }
    };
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
    checkAchievements();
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
  /* Score card image (canvas) — share the picture, not just a link. */
  function scoreCard(game, score) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1080, 1080);
    g.addColorStop(0, '#2a165e'); g.addColorStop(0.55, '#7b2ff7'); g.addColorStop(1, '#ff4d8d');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1080);
    x.textAlign = 'center'; x.fillStyle = '#ffd23d';
    x.font = '900 64px system-ui, sans-serif'; x.fillText('🎮 FUNTRO', 540, 170);
    x.fillStyle = '#fff'; x.font = '800 76px system-ui, sans-serif';
    x.fillText(GAMES[game].name, 540, 330);
    x.font = '900 300px system-ui, sans-serif'; x.fillText(String(score), 540, 660);
    const lv = levelFor(game, score);
    x.fillStyle = '#ffd23d'; x.font = '800 64px system-ui, sans-serif';
    x.fillText('⭐ Level ' + lv + ' · ' + levelName(lv), 540, 790);
    x.fillStyle = '#fff'; x.font = '600 52px system-ui, sans-serif';
    x.fillText('Can you beat me?', 540, 910);
    x.font = '600 44px system-ui, sans-serif'; x.fillText('playfuntro.pages.dev', 540, 990);
    return c;
  }
  async function shareScoreCard(game, score) {
    const url = challengeUrl(location.origin, game, score);
    const text = 'I scored ' + score + ' in ' + GAMES[game].name + ' on FUNTRO. Can you beat me?';
    try {
      const blob = await new Promise((res) => scoreCard(game, score).toBlob(res, 'image/png'));
      const file = new File([blob], 'funtro-score.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text, url });
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'funtro-score.png'; a.click();
      notify('Score card saved! 📸');
    } catch (e) { if (e.name !== 'AbortError') shareChallenge(game, score); }
  }
  function endScreen(game, score, headline, detail) {
    const r = finish(game, score);
    const lv = levelFor(game, score);
    const challengeScore = routeChallenge && routeChallenge.game === game ? routeChallenge.score : null;
    const hook = nearMiss(score, r.best, challengeScore);
    shell(GAMES[game].name, 'Challenge complete!',
      '<h3>' + headline + '</h3><p>' + detail + '</p>' +
      '<p class="level-line">⭐ Level ' + lv + ' · ' + levelName(lv) + '</p>' +
      (hook ? '<p class="near-miss">' + hook + '</p>' : '') +
      '<p class="muted">' + (r.isBest ? 'New personal best! 🎉' : 'Your best: ' + r.best) + '</p>' +
      '<div class="end-actions"><button class="primary" id="shareScore">⚔️ Challenge ↗</button>' +
      '<button class="play inline" id="again">▶ Play again</button>' +
      '<button class="play inline" id="shareCard">📸 Score card</button></div>' +
      '<div class="end-actions" style="grid-template-columns:1fr"><button class="primary" id="duelBtn">🤺 Friend duel — same game, winner takes all</button></div>' +
      '<p class="near-miss" id="duelResult"></p>' +
      leaderboardBlock(game, score));
    sfx('win'); buzz(40);
    $('#shareScore').onclick = () => shareChallenge(game, score);
    $('#shareCard').onclick = () => shareScoreCard(game, score);
    $('#again').onclick = () => open(game);
    $('#duelBtn').onclick = async () => {
      const name = cleanName(localStorage.getItem('funtro:v2:name') || '') || 'Player';
      try {
        const r = await fetch('/api/duel', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ game, name, score }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Duel failed');
        const url = location.origin + GAMES[game].route + '?duel=' + d.id;
        const text = '🤺 Duel! I scored ' + score + ' in ' + GAMES[game].name + '. Play the same game — winner takes all!';
        if (navigator.share) await navigator.share({ title: 'FUNTRO Duel', text, url });
        else { await navigator.clipboard.writeText(text + ' ' + url); notify('Duel link copied! 🤺'); }
      } catch (e) { if (e.name !== 'AbortError') notify(e.message || 'Duel failed — try again.'); }
    };
    /* Arrived from a duel link: submit this score and show the result. */
    if (routeDuelId && routeDuel && routeDuel.game === game) {
      const name = cleanName(localStorage.getItem('funtro:v2:name') || '') || 'Player';
      fetch('/api/duel', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: routeDuelId, name, score }) })
        .then((r) => r.json()).then((d) => {
          const el = $('#duelResult');
          if (!el || !d.host) return;
          el.textContent = score > d.host.score
            ? '🏆 Duel won! You ' + score + ' — ' + d.host.name + ' ' + d.host.score
            : score === d.host.score
              ? '🤝 Duel tied at ' + score + '! Play again to break it.'
              : '😤 Duel lost: you ' + score + ' — ' + d.host.name + ' ' + d.host.score + '. Rematch?';
        }).catch(() => {});
    }
    wireLeaderboard(game, score);
  }

  const GAME_TIPS = {
    tap: ['🟢 Green means tap fast — every tap is +1', '🔴 Red is a trap — hands off or lose 2', '⏱ You have 15 seconds. Beat your best!'],
    reaction: ['🟢 Wait for green, then tap instantly', '🚫 Tap too early and the round resets', '⚡ The faster you tap, the higher you score'],
    emoji: ['🤔 Each emoji clue hides a phrase', '🎬 Think movies, sayings and everyday things', '🏆 5 puzzles — a perfect score is 5 / 5'],
    quiz: ['🧠 5 quick questions, no timer pressure', '✅ Only one answer is correct', '🏆 Get all 5 right for a perfect score'],
    memory: ['🃏 Flip two cards — find the matching pair', '🧠 Remember where each emoji hides', '⚡ Fewer flips + faster = higher score'],
    color: ['🎨 Tap the INK colour, not the word!', '🧠 Your brain will try to read — fight it', '⏱ 30 seconds, +10 correct, −5 wrong'],
    number: ['🔢 Tap numbers in order: 1, 2, 3 … 20', '👀 Scan the whole grid first', '⚡ Faster finish = higher score'],
    aim: ['🎯 Tap the target as fast as you can', '📍 It jumps to a new spot every hit', '⏱ 20 seconds — how many can you hit?'],
      whack: ['🐹 Moles pop up from 9 holes', '🔨 Tap them before they hide', '⏱ 30 seconds — golden mole is +30!'],
      math: ['➗ Quick sums, 4 answers', '⚡ Right answer +10, wrong −5', '⏱ 30 seconds — how fast is your brain?'],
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
    const strip = game && routeDuel && routeDuel.game === game
      ? '<p class="challenge-strip">🤺 Duel vs <b>' + esc(routeDuel.host.name) + '</b> — beat <b>' + routeDuel.host.score + '</b> in ' + GAMES[game].name + '!</p>'
      : game && routeChallenge && routeChallenge.game === game
      ? '<p class="challenge-strip">⚔️ Challenge: beat <b>' + routeChallenge.score + '</b> in ' + GAMES[game].name + '!</p>'
      : '';
    content.innerHTML = '<a class="back-home" href="/" data-back>← All games</a>' +
      (game ? '<button class="retry-btn" id="retryBtn" aria-label="Try again">↻ Try again</button>' : '') +
      '<p class="eyebrow">FUNTRO GAME</p><h2 id="gameTitle">' + title + '</h2><p class="muted">' + desc + '</p>' + strip + '<div class="game-stage">' + html + '</div>' +
      (game ? gameInfo(game) : '');
    const retry = $('#retryBtn');
    if (retry && game) retry.onclick = () => open(game);
  }
  function open(id) {
    clearTimers();
    document.body.classList.toggle('game-page', !!routeIdFromPath(location.pathname));
    modal.hidden = false;
    document.body.style.overflow = document.body.classList.contains('game-page') ? 'auto' : 'hidden';
    ({ tap: tapGame, reaction: reactionGame, emoji: () => questionGame('emoji'), quiz: () => questionGame('quiz'),
       memory: memoryGame, color: colorGame, number: numberGame, aim: aimGame, whack: whackGame, math: mathGame }[id] || tapGame)();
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
        if (isTrap) { sfx('bad'); buzz(70); } else sfx('tap');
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
        if (correct) sfx('good'); else { sfx('bad'); buzz(50); }
        later(() => { i++; render(); }, 750);
      });
    }
    render();
  }

  /* Memory Match: 12 cards, 6 pairs. Score rewards speed + few flips. */
  function memoryGame() {
    const deck = memoryDeck();
    let openCards = [], matched = 0, moves = 0, started = null, lock = false;
    shell('Memory Match', 'Flip the cards and match all 6 pairs. Fewer flips and faster = higher score!',
      '<p class="scorebar"><span class="pill">🃏 Pairs <b id="pairs">0</b>/6</span><span class="pill">👆 Flips <b id="flips">0</b></span><span class="pill">⏱ <b id="mtime">0</b>s</span></p>' +
      '<div class="memory-grid">' + deck.map((face, i) =>
        '<button class="mem-card" data-i="' + i + '" aria-label="Card ' + (i + 1) + '"><span class="mem-face">' + face + '</span></button>').join('') + '</div>' +
      '<p class="muted" id="mhint">Tap a card to start!</p>', 'memory');
    const cards = $$('.mem-card');
    function tick() {
      if (!started || matched === 6) return;
      const el = $('#mtime');
      if (el) el.textContent = Math.floor((Date.now() - started) / 1000);
      rafId = requestAnimationFrame(tick);
    }
    cards.forEach((card) => card.onclick = () => {
      if (lock || card.classList.contains('flipped') || card.classList.contains('matched')) return;
      if (!started) { started = Date.now(); tick(); }
      sfx('flip');
      card.classList.add('flipped');
      openCards.push(card);
      if (openCards.length < 2) return;
      moves++;
      $('#flips').textContent = moves;
      const [a, b] = openCards;
      openCards = [];
      if (deck[Number(a.dataset.i)] === deck[Number(b.dataset.i)]) {
        a.classList.add('matched'); b.classList.add('matched');
        matched++;
        $('#pairs').textContent = matched;
        sfx('good'); buzz(30);
        $('#mhint').textContent = matched === 6 ? 'All matched! 🎉' : 'Match! ' + (6 - matched) + ' pairs left.';
        if (matched === 6) {
          const secs = (Date.now() - started) / 1000;
          clearTimers();
          later(() => endScreen('memory', memoryScore(secs, moves),
            'Solved in ' + Math.round(secs) + 's! Score: ' + memoryScore(secs, moves),
            moves + ' flips for 6 pairs.'), 650);
        }
      } else {
        lock = true;
        sfx('bad');
        later(() => { a.classList.remove('flipped'); b.classList.remove('flipped'); lock = false; }, 700);
      }
    });
  }

  /* Color Rush: Stroop test — tap the ink colour, not the word. 30 seconds. */
  function colorGame() {
    let score = 0, active = false, round = null, endAt = 0, streak = 0;
    shell('Color Rush', 'Tap the INK colour — not what the word says! +10 correct, −5 wrong. 30 seconds.',
      '<p class="scorebar"><span class="pill">⏱ <b id="cleft">30</b>s</span><span class="pill">⭐ Score <b id="cscore">0</b></span></p>' +
      '<div class="stroop-word" id="stroopWord">Ready?</div>' +
      '<div class="answers color-answers" id="colorBtns"></div>' +
      '<button class="big-btn" id="colorStart">Start game</button>' +
      '<p class="muted" id="chint">Your brain wants to read the word. Fight it!</p>', 'color');
    function next() {
      round = stroopRound();
      const w = $('#stroopWord');
      w.textContent = COLORS[round.word].name;
      w.style.color = COLORS[round.ink].hex;
      $('#colorBtns').innerHTML = round.options.map((ci, n) =>
        '<button data-color="' + n + '" style="--c:' + COLORS[ci].hex + '">' + COLORS[ci].name + '</button>').join('');
      $$('#colorBtns [data-color]').forEach((b) => b.onclick = () => {
        if (!active) return;
        const correct = Number(b.dataset.color) === round.answer;
        score = colorScore(score, correct);
        streak = correct ? streak + 1 : 0;
        const bonus = comboBonus(streak);
        if (bonus) { score += bonus; notify('🔥 Combo x' + streak + '! +' + bonus + ' bonus'); }
        $('#cscore').textContent = score;
        $('#chint').textContent = correct ? 'Correct! +10 ✓' + (streak >= 3 ? ' 🔥 x' + streak : '') : 'Wrong ink! −5';
        if (correct) sfx('good'); else { sfx('bad'); buzz(50); }
        next();
      });
    }
    function tick() {
      if (!active) return;
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const el = $('#cleft'); if (el) el.textContent = left;
      if (!left) {
        active = false; clearTimers();
        endScreen('color', score, 'Time up! Score: ' + score, 'Stroop master or word reader?');
        return;
      }
      rafId = requestAnimationFrame(tick);
    }
    $('#colorStart').onclick = (e) => {
      e.target.remove();
      active = true; endAt = Date.now() + 30000;
      next(); tick();
    };
  }

  /* Number Rush: tap 1..20 in order as fast as possible. */
  function numberGame() {
    const nums = shuffle(Array.from({ length: 20 }, (_, i) => i + 1));
    let nextNum = 1, started = null;
    shell('Number Rush', 'Tap the numbers in order — 1, 2, 3 … all the way to 20. Fastest wins!',
      '<p class="scorebar"><span class="pill">🔢 Next: <b id="nextNum">1</b></span><span class="pill">⏱ <b id="ntime">0.0</b>s</span></p>' +
      '<div class="number-grid">' + nums.map((n) =>
        '<button class="num-btn" data-n="' + n + '">' + n + '</button>').join('') + '</div>' +
      '<p class="muted" id="nhint">Tap 1 to start the clock!</p>', 'number');
    function tick() {
      if (!started || nextNum > 20) return;
      const el = $('#ntime');
      if (el) el.textContent = ((Date.now() - started) / 1000).toFixed(1);
      rafId = requestAnimationFrame(tick);
    }
    $$('.num-btn').forEach((b) => b.onclick = () => {
      const n = Number(b.dataset.n);
      if (n !== nextNum) {
        if (started) { sfx('bad'); buzz(40); b.classList.add('wrong'); later(() => b.classList.remove('wrong'), 300); }
        return;
      }
      if (!started) { started = Date.now(); tick(); }
      b.classList.add('done'); b.disabled = true;
      sfx('tap');
      nextNum++;
      if (nextNum > 20) {
        const secs = (Date.now() - started) / 1000;
        clearTimers();
        later(() => endScreen('number', numberScore(secs),
          'Finished in ' + secs.toFixed(1) + 's! Score: ' + numberScore(secs),
          'Eagle eyes! Can you go faster?'), 400);
      } else {
        $('#nextNum').textContent = nextNum;
      }
    });
  }

  /* Aim Trainer: target jumps around; hit as many as you can in 20 seconds. */

  function whackGame() {
    let score = 0, hits = 0, active = false, endAt = 0, mole = -1, golden = false;
    shell('Whack-a-Mole', 'Moles pop up — whack them fast! Golden mole is +30. 30 seconds!',
      '<p class="scorebar"><span class="pill">⏱ <b id="wleft">30</b>s</span><span class="pill">🔨 Hits <b id="whits">0</b></span><span class="pill">⭐ Score <b id="wscore">0</b></span></p>' +
      '<div class="whack-grid">' + Array.from({length:9},(_,i)=>'<button class="hole" data-hole="'+i+'" aria-label="Hole '+(i+1)+'">🕳️</button>').join('') + '</div>' +
      '<button class="big-btn" id="wstart">Start game</button>', 'whack');
    const holes = $$('.hole');
    function pop() {
      if (!active) return;
      holes.forEach(h => h.textContent = '🕳️');
      mole = Math.floor(Math.random() * 9); golden = Math.random() < 0.15;
      holes[mole].textContent = golden ? '🌟' : '🐹';
      later(pop, Math.max(450, 950 - hits * 18));
    }
    holes.forEach(h => h.onclick = () => {
      if (!active) return;
      if (Number(h.dataset.hole) === mole) {
        hits++; score += golden ? 30 : 10; sfx('pop'); buzz(15);
        $('#whits').textContent = hits; $('#wscore').textContent = score;
        h.textContent = '💥'; mole = -1;
      } else { score = Math.max(0, score - 5); $('#wscore').textContent = score; }
    });
    $('#wstart').onclick = () => {
      active = true; endAt = Date.now() + 30000; $('#wstart').hidden = true; pop();
      const tick = () => {
        if (!active) return;
        const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        const el = $('#wleft'); if (el) el.textContent = left;
        if (!left) { active = false; clearTimers();
          endScreen('whack', score, 'Time up! ' + hits + ' moles whacked — score: ' + score, hits >= 30 ? 'Mole master! 🏆' : 'The moles fear you now 🐹');
          return; }
        rafId = requestAnimationFrame(tick);
      };
      tick();
    };
  }

  function mathGame() {
    let score = 0, right = 0, active = false, endAt = 0, answer = 0;
    shell('Math Rush', 'Quick sums against the clock. Right +10, wrong −5. 30 seconds!',
      '<p class="scorebar"><span class="pill">⏱ <b id="mleft">30</b>s</span><span class="pill">✅ <b id="mright">0</b></span><span class="pill">⭐ Score <b id="mscore">0</b></span></p>' +
      '<h3 id="msum" style="text-align:center;font-size:40px">Ready?</h3>' +
      '<div class="math-grid" id="mopts"></div>' +
      '<button class="big-btn" id="mstart">Start game</button>', 'math');
    function next() {
      const a = 2 + Math.floor(Math.random() * 28), b = 2 + Math.floor(Math.random() * 28);
      const ops = ['+', '−', '×']; const op = ops[Math.floor(Math.random() * 3)];
      answer = op === '+' ? a + b : op === '−' ? a - b : a * b;
      $('#msum').textContent = a + ' ' + op + ' ' + b + ' = ?';
      const opts = new Set([answer]);
      while (opts.size < 4) opts.add(answer + [1,-1,2,-2,10,-10,3,-3][Math.floor(Math.random()*8)]);
      $('#mopts').innerHTML = [...opts].sort(() => Math.random() - 0.5)
        .map(v => '<button class="math-opt" data-v="' + v + '">' + v + '</button>').join('');
      $$('.math-opt').forEach(btn => btn.onclick = () => {
        if (!active) return;
        if (Number(btn.dataset.v) === answer) { right++; score += 10; sfx('pop'); }
        else { score = Math.max(0, score - 5); sfx('bad'); buzz(30); }
        $('#mright').textContent = right; $('#mscore').textContent = score; next();
      });
    }
    $('#mstart').onclick = () => {
      active = true; endAt = Date.now() + 30000; $('#mstart').hidden = true; next();
      const tick = () => {
        if (!active) return;
        const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        const el = $('#mleft'); if (el) el.textContent = left;
        if (!left) { active = false; clearTimers();
          endScreen('math', score, 'Time up! ' + right + ' right answers — score: ' + score, right >= 20 ? 'Human calculator! 🧮🏆' : 'Brain warmed up 🧠');
          return; }
        rafId = requestAnimationFrame(tick);
      };
      tick();
    };
  }

  function aimGame() {
    let score = 0, hits = 0, active = false, endAt = 0;
    shell('Aim Trainer', 'Tap the target every time it appears. 20 seconds — how sharp is your aim?',
      '<p class="scorebar"><span class="pill">⏱ <b id="aleft">20</b>s</span><span class="pill">🎯 Hits <b id="hits">0</b></span><span class="pill">⭐ Score <b id="ascore">0</b></span></p>' +
      '<div class="aim-arena" id="arena"><button class="aim-target" id="aimTarget" hidden aria-label="Target">🎯</button>' +
      '<button class="big-btn aim-start" id="aimStart">Start game</button></div>' +
      '<p class="muted">Each hit is +10. The target shrinks as you score!</p>', 'aim');
    const arena = $('#arena'), target = $('#aimTarget');
    function place() {
      const size = Math.max(44, 76 - hits * 2);
      target.style.width = size + 'px'; target.style.height = size + 'px';
      target.style.fontSize = Math.round(size * 0.55) + 'px';
      const maxX = Math.max(0, arena.clientWidth - size - 8);
      const maxY = Math.max(0, arena.clientHeight - size - 8);
      target.style.left = (4 + Math.random() * maxX) + 'px';
      target.style.top = (4 + Math.random() * maxY) + 'px';
    }
    function tick() {
      if (!active) return;
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const el = $('#aleft'); if (el) el.textContent = left;
      if (!left) {
        active = false; clearTimers();
        endScreen('aim', score, 'Time up! ' + hits + ' hits — score: ' + score, 'Sharpshooter status: ' + (hits >= 25 ? 'legendary 🏆' : hits >= 15 ? 'sharp 🎯' : 'warming up 💪'));
        return;
      }
      rafId = requestAnimationFrame(tick);
    }
    target.onclick = () => {
      if (!active) return;
      hits++; score += 10;
      $('#hits').textContent = hits;
      $('#ascore').textContent = score;
      sfx('tap'); buzz(15);
      place();
    };
    $('#aimStart').onclick = (e) => {
      e.target.remove();
      target.hidden = false;
      active = true; endAt = Date.now() + 20000;
      place(); tick();
    };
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
  const muteBtn = $('#muteBtn');
  if (muteBtn) muteBtn.onclick = () => {
    localStorage.setItem('funtro:v2:muted', muted() ? '0' : '1');
    renderMute();
    if (!muted()) sfx('good');
  };
  /* Today's best across all games, from the real leaderboard. */
  async function renderTodayBest() {
    const el = $('#todayBest');
    if (!el) return;
    const today = dateKey();
    let best = null;
    for (const g of GAME_IDS) {
      try {
        const entries = await fetchBoard(g);
        for (const e of entries) {
          if (e.ts && dateKey(new Date(e.ts)) === today && (!best || e.score > best.score)) {
            best = { game: g, name: e.name, score: e.score };
          }
        }
      } catch (err) { /* board warming up */ }
    }
    el.innerHTML = best
      ? '<div><p class="eyebrow">👑 TODAY\'S BEST</p><h2>' + esc(best.name) + ' · ' + best.score + '</h2>' +
        '<p>in ' + GAMES[best.game].name + ' — can you beat it today?</p></div>' +
        '<a class="primary daily-play" href="' + GAMES[best.game].route + '" data-open="' + best.game + '">Play ' + GAMES[best.game].name + ' ↗</a>'
      : '<div><p class="eyebrow">👑 TODAY\'S BEST</p><h2>No score yet today</h2>' +
        '<p>Play any game and put your name on top!</p></div>';
  }
  renderMute();
  $$('#boardTabs .filter').forEach((b) => b.onclick = () => { boardGame = b.dataset.board; renderBoard(); });
  renderBoard();
  renderTodayBest();
  renderAchievements();
  renderChallenge();
  stats();
  const initialRoute = routeIdFromPath(location.pathname);
  if (initialRoute) open(initialRoute);
}
