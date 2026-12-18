'use strict';
const assert = require('node:assert');
const L = require('../app.js');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('per-game storage keys are separate', () => {
  const keys = L.GAME_IDS.map(g => L.storageKey(g, 'best'));
  assert.strictEqual(new Set(keys).size, 4);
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
    ['tap-trap', 'reaction-rush', 'emoji-decode', 'quick-quiz']);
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
  assert.ok(L.QUESTIONS.length >= 30, 'quiz >= 30');
  assert.ok(L.PUZZLES.length >= 20, 'emoji >= 20');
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
console.log('\n' + n + ' tests passed');
