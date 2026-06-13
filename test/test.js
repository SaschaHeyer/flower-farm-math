import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weddingStems, csaPricing, priceAtMargin, reconcile, ARRANGEMENTS } from '../src/index.js';

// ---- wedding ----
test('weddingStems matches the hosted calculator defaults (671 → 752)', () => {
  // The exact default arrangement list the Stemwise wedding calculator ships.
  const pieces = [
    { type: 'bridal-bouquet', qty: 1 },
    { type: 'bridesmaid-bouquet', qty: 4 },
    { type: 'boutonniere', qty: 6 },
    { type: 'corsage', qty: 2 },
    { type: 'low-centerpiece', qty: 10 },
    { type: 'tall-centerpiece', qty: 0 },
    { type: 'ceremony-arch', qty: 1 },
    { type: 'aisle-marker', qty: 0 },
    { type: 'cake-flowers', qty: 1 },
  ];
  const r = weddingStems(pieces);
  assert.equal(r.total, 671);
  assert.equal(r.buffered, 752); // ceil(671 * 1.12)
  assert.equal(r.arrangements, 7); // rows with qty > 0 (tall-centerpiece & aisle-marker are 0)
  // roles sum back to the buffered total exactly (greenery is the remainder)
  const { focal, secondary, filler, greenery } = r.roles;
  assert.equal(focal + secondary + filler + greenery, 752);
  assert.equal(focal, Math.round(752 * 0.30));
});

test('weddingStems honours custom stems and a custom buffer', () => {
  const r = weddingStems([{ label: 'Cake flowers', stems: 10, qty: 2 }], { buffer: 0 });
  assert.equal(r.total, 20);
  assert.equal(r.buffered, 20);
});

// ---- csa ----
test('csaPricing matches the documented default scenario', () => {
  // 30 shares × 16 weeks @ 50% margin, default costs.
  const r = csaPricing();
  assert.equal(r.unitCost, 9.6);          // 20*0.35 + 0.60 + (6/60)*20
  assert.equal(r.pricePerWeek, 19.2);     // 9.60 / (1 - 0.50)
  assert.equal(Math.round(r.seasonPrice), 307);
  assert.equal(r.grossRevenue, 9216);
  assert.equal(r.totalProfit, 4608);
  assert.equal(r.tiers.length, 3);
});

test('priceAtMargin clamps absurd margins instead of dividing by zero', () => {
  assert.equal(priceAtMargin(10, 0), 10);
  assert.ok(Number.isFinite(priceAtMargin(10, 100))); // clamped to 0.89
});

// ---- reconcile (the wedge) ----
test('reconcile splits a week into buy-in and surplus by variety', () => {
  const r = reconcile({
    availability: [
      { name: 'Dahlia', variety: 'Café au Lait', stems: 120 },
      { name: 'Zinnia', variety: 'Benary Giant', stems: 200 },
    ],
    demand: [
      { name: 'Dahlia', variety: 'Café au Lait', stems: 180 }, // overcommitted by 60
    ],
  });
  assert.equal(r.shortfallTotal, 60);
  assert.equal(r.shortfalls[0].buyIn, 60);
  assert.equal(r.shortfalls[0].variety, 'Café au Lait');
  assert.equal(r.surplusPool, 200); // all the zinnias
  assert.equal(r.marketLeftover, 200);
});

test('reconcile builds the CSA from leftover surplus', () => {
  const r = reconcile({
    availability: [{ name: 'Zinnia', stems: 300 }],
    demand: [{ name: 'Zinnia', stems: 100 }],
    csa: { shares: 8, stemsPerShare: 20 }, // needs 160
  });
  assert.equal(r.surplusPool, 200);
  assert.equal(r.csaNeed, 160);
  assert.equal(r.csaCovered, true);
  assert.equal(r.marketLeftover, 40); // 200 - 160
});

test('reconcile flags a CSA shortfall when surplus runs out', () => {
  const r = reconcile({
    availability: [{ name: 'Zinnia', stems: 100 }],
    demand: [{ name: 'Zinnia', stems: 90 }],
    csa: { shares: 8, stemsPerShare: 20 }, // needs 160, only 10 surplus
  });
  assert.equal(r.csaCovered, false);
  assert.equal(r.csaShort, 150);
  assert.equal(r.marketLeftover, 0);
});

test('reconcile rolls up successions and is case-insensitive on variety', () => {
  const r = reconcile({
    availability: [
      { name: 'Snapdragon', variety: 'Chantilly', stems: 50 },
      { name: 'snapdragon', variety: 'chantilly', stems: 50 }, // same variety, two successions
    ],
    demand: [{ name: 'Snapdragon', variety: 'Chantilly', stems: 70 }],
  });
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].cut, 100);
  assert.equal(r.surplusPool, 30);
});

test('ARRANGEMENTS reference data is well-formed', () => {
  for (const [k, v] of Object.entries(ARRANGEMENTS)) {
    assert.ok(v.stems >= v.range[0] && v.stems <= v.range[1], `${k} default within range`);
  }
});
