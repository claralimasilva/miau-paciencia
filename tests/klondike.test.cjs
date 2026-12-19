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
  assert.equal(G.move(one, { kind: 'waste', i: 0 }, found(0)), null);
  assert.equal(G.hint(one)[1].i, 1);
  assert.ok(G.move(one, { kind: 'waste', i: 0 }, found(1)));
  assert.equal(String(G.draw(G.draw(one)).stock), '0,13');
});
