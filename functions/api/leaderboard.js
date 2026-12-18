/* FUNTRO global leaderboard — Cloudflare Pages Function + KV.
   Requires a KV namespace bound as LEADERBOARD (see DEPLOYMENT.md).
   Free tier friendly: one key per game (lb:<game>), top-50 JSON array.
   Basic anti-spam: score ceilings per game, name rules, per-IP cooldown. */

const SCORE_MAX = { tap: 60, reaction: 500, emoji: 5, quiz: 5, memory: 1000, color: 600, number: 1000, aim: 600 };
const COOLDOWN_SECONDS = 15;

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
function cleanName(name) { return String(name).trim().replace(/\s+/g, ' '); }
function validate(game, name, score) {
  if (!Object.prototype.hasOwnProperty.call(SCORE_MAX, game)) return 'Unknown game';
  if (typeof name !== 'string') return 'Name required';
  const clean = cleanName(name);
  if (clean.length < 2 || clean.length > 16) return 'Name must be 2-16 characters';
  if (!/^[\p{L}\p{M}\p{N} _.\-]+$/u.test(clean)) return 'Name has invalid characters';
  if (!Number.isInteger(score) || score <= 0 || score > SCORE_MAX[game]) return 'Score out of range';
  return null;
}
function rank(entries) {
  const best = new Map();
  for (const e of entries) {
    const key = e.name.toLowerCase();
    if (!best.has(key) || e.score > best.get(key).score) best.set(key, e);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, 50);
}
async function readBoard(kv, game) {
  const raw = await kv.get('lb:' + game);
  if (!raw) return [];
  try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : []; }
  catch (e) { return []; }
}

export async function onRequestGet({ request, env }) {
  if (!env.LEADERBOARD) return json({ error: 'Leaderboard not configured' }, 503);
  const game = new URL(request.url).searchParams.get('game') || '';
  if (!Object.prototype.hasOwnProperty.call(SCORE_MAX, game)) return json({ error: 'Unknown game' }, 400);
  const entries = await readBoard(env.LEADERBOARD, game);
  return json({ game, entries: entries.slice(0, 10) });
}

export async function onRequestPost({ request, env }) {
  if (!env.LEADERBOARD) return json({ error: 'Leaderboard not configured' }, 503);
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'Invalid JSON' }, 400); }
  const game = body && body.game;
  const name = body && typeof body.name === 'string' ? cleanName(body.name) : '';
  const score = body && body.score;
  const err = validate(game, name, score);
  if (err) return json({ error: err }, 400);

  /* Per-IP cooldown so one device cannot flood the board. */
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const rlKey = 'rl:' + ip + ':' + game;
  if (await env.LEADERBOARD.get(rlKey)) {
    return json({ error: 'Slow down — wait a few seconds before submitting again.' }, 429);
  }

  const entries = rank([...await readBoard(env.LEADERBOARD, game), { name, score, ts: Date.now() }]);
  await env.LEADERBOARD.put('lb:' + game, JSON.stringify(entries));
  await env.LEADERBOARD.put(rlKey, '1', { expirationTtl: COOLDOWN_SECONDS });
  return json({ game, entries: entries.slice(0, 10) });
}
