const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { runInNewContext } = require('node:vm');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const html = readFileSync(resolve(__dirname, '../src/assets/index.html'), 'utf8');
const moduleLike = { exports: {} };
runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { module: moduleLike });
const G = moduleLike.exports;
const blank = () => ({ stock: [], waste: [], piles: [[], [], [], [], [], [], []], found: [[], [], [], []], moves: 0, score: 0 });
const pile = (i, j) => ({ kind: 'piles', i, j });
const found = i => ({ kind: 'found', i });
test('deals 52 unique cards and reveals exactly the last card in each column', () => {
  const s = G.fresh(() => 0.72);
  assert.equal(s.stock.length, 24);
  assert.equal(new Set([...s.stock, ...s.piles.flatMap(p => p.map(c => c.id))]).size, 52);
  for (const [i, p] of s.piles.entries()) {
    assert.equal(p.length, i + 1);
    assert.equal(p.at(-1).up, true);
    assert.ok(p.slice(0, -1).every(c => !c.up));
  }
});
test('moves an alternating sequence onto an empty pile only from a king', () => {
  const s = blank();
  s.piles[0] = [{ id: 9, up: false }, { id: 12, up: true }, { id: 24, up: true }];
  assert.equal(G.move(s, pile(0, 2), pile(1)), null);
  const next = G.move(s, pile(0, 1), pile(1));
  assert.equal(next.piles[0][0].up, true);
  assert.equal(s.piles[0][0].up, false);
  assert.equal(next.piles[1].length, 2);
});
test('one-card draw, recycling, suit checks and a legal hint', () => {
  const s = blank();
  s.stock = [0, 13];
  const one = G.draw(s);
  assert.equal(one.waste.at(-1), 13);
  assert.equal(G.hint(one)[1].i, 0);
  for (let i = 0; i < 4; i++) assert.ok(G.move(one, { kind: 'waste', i: 0 }, found(i)));
  assert.equal(String(G.draw(G.draw(one)).stock), '0,13');
});

test('any Ace can choose a foundation; the next card must match its suit and rank', () => {
  const s = blank();
  const waste = { kind: 'waste', i: 0 };
  s.waste = [15, 1, 14, 13];
  let n = G.move(s, waste, found(3));
  assert.equal(n.score, 10);
  assert.equal(String(n.found[3]), '13');
  assert.equal(G.hint(n)[1].i, 3);
  assert.equal(G.move(n, waste, found(0)), null);
  n = G.move(n, waste, found(3));
  assert.equal(String(n.found[3]), '13,14');
  assert.equal(G.move(n, waste, found(3)), null);
  n.waste.pop();
  assert.ok(G.move(n, waste, found(3)));
});
test('existing foundations remain valid and can return to the tableau', () => {
  const s = blank();
  s.found[1] = [13];
  s.piles[2] = [{ id: 1, up: true }];
  s.waste = [15];
  assert.equal(G.move(s, { kind: 'waste', i: 0 }, found(1)), null);
  const n = G.move(s, found(1), pile(2));
  assert.equal(String(n.piles[2].map(card => card.id)), '1,13');
  assert.equal(n.found[1].length, 0);
  assert.equal(s.found[1].length, 1);
});
