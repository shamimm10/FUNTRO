'use strict';
const assert = require('node:assert');
const L = require('../app.js');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('per-game storage keys are separate', () => {
  const keys = L.GAME_IDS.map(g => L.storageKey(g, 'best'));
  assert.strictEqual(new Set(keys).size, 10);
  assert.notStrictEqual(L.storageKey('tap','best'), L.storageKey('quiz','best'));
});
t('routes map to games', () => {
  assert.strictEqual(L.routeIdFromPath('/games/tap-trap'), 'tap');
  assert.strictEqual(L.routeIdFromPath('/games/quick-quiz'), 'quiz');
  assert.strictEqual(L.routeIdFromPath('/nope'), null);
});
t('challenge URL goes to per-game share page', () => {
  assert.strictEqual(L.challengeUrl('https://playfuntro.pages.dev', 'tap', 23),
    'https://playfuntro.pages.dev/challenge/tap-trap.html?score=23');
  assert.strictEqual(L.challengeUrl('https://playfuntro.pages.dev', 'quiz', 5),
    'https://playfuntro.pages.dev/challenge/quick-quiz.html?score=5');
  assert.deepStrictEqual(L.GAME_IDS.map(g => L.challengeSlug(g)),
    ['tap-trap', 'reaction-rush', 'emoji-decode', 'quick-quiz',
     'memory-match', 'color-rush', 'number-rush', 'aim-trainer', 'whack-a-mole', 'math-rush']);
});
t('old challenge links still parse', () => {
  assert.deepStrictEqual(L.parseChallenge('?game=tap&score=23'), { game:'tap', score:23 });
});
t('invalid challenges rejected', () => {
  assert.strictEqual(L.parseChallenge('?game=nope&score=5'), null);
  assert.strictEqual(L.parseChallenge('?game=tap&score=-3'), null);
  assert.strictEqual(L.parseChallenge(''), null);
});
t('scoring', () => {
  assert.strictEqual(L.reactionScore(200), 300);
  assert.strictEqual(L.reactionScore(900), 0);
  assert.strictEqual(L.tapScore(5, false), 6);
  assert.strictEqual(L.tapScore(5, true), 3);
  assert.strictEqual(L.tapScore(1, true), 0);
});
t('content volume and validity', () => {
  assert.ok(L.QUESTIONS.length >= 50, 'quiz >= 50');
  assert.ok(L.PUZZLES.length >= 30, 'emoji >= 30');
  for (const q of [...L.QUESTIONS, ...L.PUZZLES]) {
    assert.strictEqual(q.a.length, 4);
    assert.ok(q.c >= 0 && q.c < 4);
  }
});
t('shuffle keeps all items, seeded shuffle is deterministic', () => {
  const a = L.shuffle([1,2,3,4,5], L.mulberry32(42));
  const b = L.shuffle([1,2,3,4,5], L.mulberry32(42));
  assert.deepStrictEqual(a, b);
  assert.deepStrictEqual(a.slice().sort(), [1,2,3,4,5]);
});
t('daily game is deterministic per date', () => {
  assert.strictEqual(L.dailyGameFor('2026-12-18'), L.dailyGameFor('2026-12-18'));
  assert.ok(L.GAME_IDS.includes(L.dailyGameFor('2026-12-19')));
});
t('streak logic', () => {
  assert.deepStrictEqual(L.nextStreak(null, '2026-12-18'), { streak:1, last:'2026-12-18' });
  assert.deepStrictEqual(L.nextStreak({streak:3,last:'2026-12-17'}, '2026-12-18'), { streak:4, last:'2026-12-18' });
  assert.deepStrictEqual(L.nextStreak({streak:3,last:'2026-12-18'}, '2026-12-18'), { streak:3, last:'2026-12-18' });
  assert.deepStrictEqual(L.nextStreak({streak:3,last:'2026-12-10'}, '2026-12-18'), { streak:1, last:'2026-12-18' });
});

t('new game scoring', () => {
  assert.strictEqual(L.memoryScore(0, 0), 1000);
  assert.strictEqual(L.memoryScore(30, 12), 640);
  assert.strictEqual(L.memoryScore(999, 999), 0);
  assert.strictEqual(L.numberScore(10), 800);
  assert.strictEqual(L.numberScore(60), 0);
  assert.strictEqual(L.colorScore(0, true), 10);
  assert.strictEqual(L.colorScore(10, false), 5);
  assert.strictEqual(L.colorScore(3, false), 0);
});
t('memory deck has 6 pairs', () => {
  const deck = L.memoryDeck(L.mulberry32(7));
  assert.strictEqual(deck.length, 12);
  for (const face of L.MEMORY_FACES) assert.strictEqual(deck.filter(f => f === face).length, 2);
});
t('stroop round is consistent', () => {
  for (let seed = 0; seed < 50; seed++) {
    const r = L.stroopRound(L.mulberry32(seed));
    assert.strictEqual(r.options.length, 4);
    assert.strictEqual(new Set(r.options).size, 4);
    assert.strictEqual(r.options[r.answer], r.ink);
    assert.ok(r.word >= 0 && r.word < L.COLORS.length);
  }
});
t('achievements earned from progress', () => {
  const none = L.earnedAchievements({ totalPlays:0, gamesPlayed:0, streak:0, best:{} });
  assert.deepStrictEqual(none, []);
  const some = L.earnedAchievements({ totalPlays:12, gamesPlayed:10, streak:7,
    best:{ quiz:5, tap:30, reaction:310, memory:750 } });
  for (const id of ['first-game','play-10','all-games','streak-3','streak-7','perfect','tap-25','fast-finger','memory-pro'])
    assert.ok(some.includes(id), id);
  assert.ok(!some.includes('play-50'));
});
t('leaderboard validation', () => {
  assert.strictEqual(L.validLeaderboardEntry('tap', 'Shamim', 23), null);
  assert.strictEqual(L.validLeaderboardEntry('memory', 'শামিম', 640), null);
  assert.ok(L.validLeaderboardEntry('tap', 'Shamim', 9999));   // over ceiling
  assert.ok(L.validLeaderboardEntry('quiz', 'Shamim', 6));      // over ceiling
  assert.ok(L.validLeaderboardEntry('nope', 'Shamim', 5));
  assert.ok(L.validLeaderboardEntry('tap', 'x', 5));            // name too short
  assert.ok(L.validLeaderboardEntry('tap', '<script>', 5));     // bad chars
  assert.ok(L.validLeaderboardEntry('tap', 'Shamim', 0));
  assert.ok(L.validLeaderboardEntry('tap', 'Shamim', 2.5));
  assert.strictEqual(L.cleanName('  A  B '), 'A B');
});
t('leaderboard ranking keeps best per player', () => {
  const ranked = L.rankEntries([
    { name:'Ana', score:10, ts:1 }, { name:'ana', score:25, ts:2 },
    { name:'Bob', score:20, ts:3 }, { name:'Cid', score:20, ts:0 },
  ]);
  assert.deepStrictEqual(ranked.map(e => e.name + ':' + e.score), ['ana:25', 'Cid:20', 'Bob:20']);
});
t('score ceilings cover all games', () => {
  assert.deepStrictEqual(Object.keys(L.SCORE_MAX).sort(), L.GAME_IDS.slice().sort());
});
/* Leaderboard API against a mock KV that enforces Cloudflare's real rule:
   expirationTtl must be at least 60 seconds (the 15s TTL crashed live). */

t('viral levels, near-miss and combo', () => {
  assert.strictEqual(L.levelFor('aim', 0), 1);
  assert.strictEqual(L.levelFor('aim', 340), 6);
  assert.strictEqual(L.levelFor('quiz', 5), 10);
  assert.strictEqual(L.levelName(10), 'GOAT');
  assert.ok(L.nearMiss(339, 340, null).includes('2 more'));
  assert.ok(L.nearMiss(341, 340, 340).includes('beat the challenge'));
  assert.strictEqual(L.comboBonus(5), 25);
  assert.strictEqual(L.comboBonus(4), 0);
});

(async () => {
  const api = await import('../functions/api/leaderboard.js');
  const store = new Map();
  const kv = {
    get: async k => (store.has(k) ? store.get(k) : null),
    put: async (k, v, o) => {
      if (o && o.expirationTtl !== undefined && o.expirationTtl < 60)
        throw new Error('KV expirationTtl must be at least 60');
      store.set(k, v);
    },
  };
  const post = (name, score, ip) => api.onRequestPost({
    request: new Request('https://x/api/leaderboard', {
      method: 'POST', headers: { 'cf-connecting-ip': ip || '1.2.3.4' },
      body: JSON.stringify({ game: 'aim', name, score }),
    }),
    env: { LEADERBOARD: kv },
  });
  let r = await post('Shamim', 340);
  assert.strictEqual(r.status, 200, 'first submit');
  r = await post('Shamim', 350);
  assert.strictEqual(r.status, 429, 'cooldown submit');
  assert.ok((await r.json()).error.includes('অপেক্ষা'), 'cooldown message');
  r = await post('Other', 100, '5.6.7.8');
  assert.strictEqual(r.status, 200, 'other player submit');
  const board = JSON.parse(store.get('lb:aim'));
  assert.deepStrictEqual(board.map(e => e.name + ':' + e.score), ['Shamim:340', 'Other:100']);
  n++; console.log('ok - leaderboard submit/cooldown (KV TTL rule)');
  console.log('\n' + n + ' tests passed');
})().catch(e => { console.error(e); process.exit(1); });
