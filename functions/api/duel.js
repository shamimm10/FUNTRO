/* FUNTRO friend duel — Cloudflare Pages Function + KV (LEADERBOARD binding).
   Create a duel with your score, share the link, friend plays the same
   game and the higher score wins. Rooms live 24 hours. */

const SCORE_MAX = { tap: 60, reaction: 500, emoji: 5, quiz: 5, memory: 1000, color: 600, number: 1000, aim: 600, whack: 600, math: 600 };

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}
function cleanName(name) { return String(name || '').trim().replace(/\s+/g, ' '); }
function validate(game, name, score) {
  if (!Object.prototype.hasOwnProperty.call(SCORE_MAX, game)) return 'Unknown game';
  if (name.length < 2 || name.length > 16) return 'Name must be 2-16 characters';
  if (!/^[\p{L}\p{M}\p{N} _.\-]+$/u.test(name)) return 'Name has invalid characters';
  if (!Number.isInteger(score) || score <= 0 || score > SCORE_MAX[game]) return 'Score out of range';
  return null;
}
function newId() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  for (const b of buf) id += chars[b % chars.length];
  return id;
}

export async function onRequestGet({ request, env }) {
  if (!env.LEADERBOARD) return json({ error: 'Duel not configured' }, 503);
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[a-z0-9]{8}$/.test(id)) return json({ error: 'Bad duel id' }, 400);
  const raw = await env.LEADERBOARD.get('duel:' + id);
  if (!raw) return json({ error: 'Duel not found or expired' }, 404);
  return json(JSON.parse(raw));
}

export async function onRequestPost({ request, env }) {
  if (!env.LEADERBOARD) return json({ error: 'Duel not configured' }, 503);
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'Invalid JSON' }, 400); }
  const name = cleanName(body && body.name);
  const score = body && body.score;

  /* Join an existing duel */
  if (body && body.id) {
    const id = String(body.id);
    if (!/^[a-z0-9]{8}$/.test(id)) return json({ error: 'Bad duel id' }, 400);
    const raw = await env.LEADERBOARD.get('duel:' + id);
    if (!raw) return json({ error: 'Duel not found or expired' }, 404);
    const duel = JSON.parse(raw);
    const err = validate(duel.game, name, score);
    if (err) return json({ error: err }, 400);
    if (!duel.opponent || score > duel.opponent.score) {
      duel.opponent = { name, score, ts: Date.now() };
      await env.LEADERBOARD.put('duel:' + id, JSON.stringify(duel), { expirationTtl: 86400 });
    }
    return json(duel);
  }

  /* Create a new duel */
  const game = body && body.game;
  const err = validate(game, name, score);
  if (err) return json({ error: err }, 400);
  const id = newId();
  const duel = { id, game, host: { name, score, ts: Date.now() }, opponent: null };
  await env.LEADERBOARD.put('duel:' + id, JSON.stringify(duel), { expirationTtl: 86400 });
  return json(duel);
}
