// Logic tests for Step 1 bill maths (src/lib/billMath.ts), mirroring the
// acceptance cases in STEP1-BILL-CONNECT-PLAN-2026-12-23.md and the SQL in
// supabase/migrations/004_bill_connect.sql (save_bill / delete_bill).
// Run: node scripts/test-bill-math.mjs
import assert from 'node:assert';
import { computeBill, DENOMINATIONS } from '../src/lib/billMath.ts';

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`); };

// Plan case 1: 367 bill, 500 received -> 133 change, paid in full.
check('367 bill / 500 received -> 133 change', () => {
  const b = computeBill({
    lines: [
      { qty: 1, unitPrice: 149, purchasePrice: 119 },
      { qty: 2, unitPrice: 65, purchasePrice: 52 },
      { qty: 1, unitPrice: 88, purchasePrice: 70 },
    ],
    method: 'cash', amountReceived: 500,
  });
  assert.equal(b.total, 367);
  assert.equal(b.paid, 367);
  assert.equal(b.change, 133);
  assert.equal(b.balance, 0);
  assert.equal(b.status, 'paid');
  assert.equal(b.profit, 367 - (119 + 104 + 70)); // 74
});

// Plan case 2: 500 bill, 300 received -> 200 balance to udhaar, sale still 500.
check('500 bill / 300 received -> 200 udhaar balance', () => {
  const b = computeBill({
    lines: [{ qty: 2, unitPrice: 250, purchasePrice: 200 }],
    method: 'cash', amountReceived: 300,
  });
  assert.equal(b.total, 500);
  assert.equal(b.paid, 300);
  assert.equal(b.balance, 200);
  assert.equal(b.change, 0);
  assert.equal(b.status, 'unpaid');
  assert.equal(b.profit, 100);
});

// Full udhaar: nothing received even if a stray amount is typed.
check('full udhaar ignores received amount', () => {
  const b = computeBill({
    lines: [{ qty: 1, unitPrice: 200, purchasePrice: 150 }],
    method: 'udhaar', amountReceived: 200,
  });
  assert.equal(b.received, 0);
  assert.equal(b.paid, 0);
  assert.equal(b.balance, 200);
});

// Exact payment, no change, no balance.
check('exact payment', () => {
  const b = computeBill({
    lines: [{ qty: 3, unitPrice: 100, purchasePrice: 80 }],
    method: 'jazzcash', amountReceived: 300,
  });
  assert.equal(b.change, 0);
  assert.equal(b.balance, 0);
  assert.equal(b.status, 'paid');
});

// Discount + tax: profit excludes tax and reflects the discount.
check('discount and tax', () => {
  const b = computeBill({
    lines: [{ qty: 1, unitPrice: 1000, purchasePrice: 700 }],
    discount: 100, taxPercent: 10, method: 'bank', amountReceived: 990,
  });
  assert.equal(b.afterDiscount, 900);
  assert.equal(b.tax, 90);
  assert.equal(b.total, 990);
  assert.equal(b.profit, 200); // 900 - 700, tax not counted as profit
  assert.equal(b.balance, 0);
});

// Free-text lines earn zero profit (cost unknown), product lines still count.
check('free-text line zero profit', () => {
  const b = computeBill({
    lines: [
      { qty: 1, unitPrice: 100, purchasePrice: 60 },
      { qty: 1, unitPrice: 50 }, // free text
    ],
    method: 'cash', amountReceived: 150,
  });
  assert.equal(b.total, 150);
  assert.equal(b.profit, 40);
});

// Denomination buttons cover the plan's notes.
check('denominations', () => {
  assert.deepEqual(DENOMINATIONS, [10, 20, 50, 100, 500, 1000, 5000]);
  // 500 note tapped once on a 367 bill reproduces case 1's change.
  const received = 0 + 500;
  assert.equal(received - 367, 133);
});

// --- Stock / reversal logic (mirrors save_bill + reverse_bill_postings) ---
// No local Postgres is available, so the SQL is reviewed by hand; these
// checks pin the arithmetic the SQL implements: aggregated deduction,
// insufficient-stock block, and exact restoration on delete/edit.
function simulateStock(stock, billLines, action) {
  const needed = {};
  for (const l of billLines) {
    if (l.productId) needed[l.productId] = (needed[l.productId] ?? 0) + l.qty;
  }
  const next = { ...stock };
  if (action === 'save') {
    for (const [id, qty] of Object.entries(needed)) {
      if ((next[id] ?? 0) < qty) {
        throw new Error(`INSUFFICIENT_STOCK: ${id} — available ${next[id] ?? 0}`);
      }
    }
    for (const [id, qty] of Object.entries(needed)) next[id] -= qty;
  } else if (action === 'reverse') {
    for (const [id, qty] of Object.entries(needed)) next[id] = (next[id] ?? 0) + qty;
  }
  return next;
}

check('stock deducted per product, aggregated across lines', () => {
  const after = simulateStock(
    { rice: 32, milk: 28, eggs: 18 },
    [
      { productId: 'rice', qty: 1 }, { productId: 'milk', qty: 2 },
      { productId: 'eggs', qty: 1 }, { productId: 'rice', qty: 1 },
    ],
    'save',
  );
  assert.deepEqual(after, { rice: 30, milk: 26, eggs: 17 });
});

check('insufficient stock blocks the whole bill', () => {
  assert.throws(
    () => simulateStock({ rice: 2 }, [{ productId: 'rice', qty: 3 }], 'save'),
    /INSUFFICIENT_STOCK: rice — available 2/,
  );
});

check('delete/edit reversal restores stock exactly', () => {
  const lines = [{ productId: 'rice', qty: 1 }, { productId: 'milk', qty: 2 }];
  const afterSave = simulateStock({ rice: 32, milk: 28 }, lines, 'save');
  const afterReverse = simulateStock(afterSave, lines, 'reverse');
  assert.deepEqual(afterReverse, { rice: 32, milk: 28 });
});

console.log(`\n${passed} checks passed`);
