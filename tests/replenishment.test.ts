import assert from "node:assert/strict";
import test from "node:test";
import {
  currentPosition,
  purchaseRequirement,
  draftCoverage,
  worksheetQuantity,
} from "../apps/api/src/modules/replenishment/models/position.ts";

const stock = { onHand: 30, held: 5, minimum: 10 };
const line = {
  id: "line",
  orderId: "order",
  ordered: 30,
  cancelled: 2,
  order: { confirmedAt: new Date(0) },
};
const sale = { ...line, shipped: 5, reserved: 15 };
const purchase = { ...line, received: 8 };
const draft = { confirmedAt: null };

test("separates reservations, unallocated demand, incoming and draft quantities", () => {
  const result = currentPosition(
    stock,
    [sale, { ...sale, order: draft, reserved: 0 }],
    [
      purchase,
      {
        ...purchase,
        id: "pending",
        orderId: "draft",
        received: 0,
        order: draft,
      },
      { ...purchase, id: "closed", received: 28 },
    ],
  );
  assert.deepEqual(result, {
    ...stock,
    balance: 22,
    immediateShortage: 0,
    available: 10,
    reserved: 15,
    belowMinimum: false,
    unreservedDemand: 8,
    incoming: 20,
    draftPurchases: 28,
    demand: [
      {
        orderId: "order",
        lineId: "line",
        outstanding: 23,
        reserved: 15,
        unreserved: 8,
      },
    ],
    supply: [
      { orderId: "order", lineId: "line", confirmed: true, outstanding: 20 },
      {
        orderId: "draft",
        lineId: "pending",
        confirmed: false,
        outstanding: 28,
      },
    ],
  });
});

test("M6 warning uses today's availability even when incoming covers the gap", () => {
  const result = currentPosition({ ...stock, minimum: 11 }, [sale], [purchase]);
  assert.equal(result.belowMinimum, true);
  assert.equal(result.available, 10);
});

test("preserves unset and zero floors with no movements", () => {
  for (const minimum of [null, 0]) {
    const result = currentPosition({ onHand: 0, held: 0, minimum }, [], []);
    assert.equal(result.minimum, minimum);
    assert.equal(result.belowMinimum, false);
  }
});

test("multiple lines retain separate evidence and closed sales drop out", () => {
  const result = currentPosition(
    stock,
    [
      sale,
      { ...sale, id: "second", reserved: 1 },
      { ...sale, id: "closed", shipped: 28, reserved: 0 },
    ],
    [],
  );
  assert.equal(result.available, 9);
  assert.equal(result.unreservedDemand, 30);
  assert.deepEqual(
    result.demand.map((l) => l.lineId),
    ["line", "second"],
  );
});

test("rejects inconsistent quantities instead of suggesting from invalid evidence", () => {
  assert.throws(
    () => currentPosition(stock, [{ ...sale, reserved: 24 }], []),
    RangeError,
  );
  assert.throws(
    () => currentPosition(stock, [], [{ ...purchase, received: 29 }]),
    RangeError,
  );
});

test("only below reorder triggers, regardless of the separate minimum warning", () => {
  const position = currentPosition(
    { ...stock, minimum: 11 },
    [sale],
    [purchase],
  );
  assert.equal(position.belowMinimum, true);
  assert.equal(position.balance, 22);
  for (const [reorderLevel, expected] of [
    [22, 0],
    [20, 0],
    [23, 28],
  ]) {
    assert.equal(
      purchaseRequirement(position, {
        kind: "target",
        reorderLevel,
        target: 50,
      }),
      expected,
    );
  }
});

const target = { kind: "target", reorderLevel: 20, target: 50 } as const;
const empty = { onHand: 0, held: 0, minimum: null };

test("negative balance includes unmet demand once and excludes draft supply", () => {
  const position = currentPosition(
    { ...stock, onHand: 20 },
    [sale],
    [{ ...purchase, order: draft, received: 0 }],
  );
  assert.equal(position.draftPurchases, 28);
  assert.equal(position.balance, -8);
  assert.equal(purchaseRequirement(position, target), 58);
  assert.equal(purchaseRequirement(position, { kind: "demand" }), 8);
  assert.equal(
    purchaseRequirement(position, { ...target, reorderLevel: 0, target: 0 }),
    8,
  );
});

test("incoming covers demand in quantity while today's shortage stays visible", () => {
  const position = currentPosition(
    { ...empty, onHand: 20 },
    [{ ...sale, ordered: 40, cancelled: 0, shipped: 0, reserved: 0 }],
    [{ ...purchase, ordered: 50, cancelled: 0, received: 0 }],
  );
  assert.equal(position.immediateShortage, 20);
  assert.equal(position.balance, 30);
  assert.equal(purchaseRequirement(position, { kind: "demand" }), 0);
  assert.equal(purchaseRequirement(position, target), 0);
});

test("disabled and missing policies do not produce a purchase quantity", () => {
  const position = currentPosition(empty, [], []);
  assert.equal(draftCoverage(position, null), null);
  assert.equal(draftCoverage(position, { kind: "disabled" }), null);
  assert.equal(
    purchaseRequirement(position, { ...target, reorderLevel: 50 }),
    50,
  );
});

test("fixed batch respects equality and exposes shortage beyond one batch", () => {
  const fixed = { kind: "fixed", reorderLevel: 0, quantity: 12 } as const;
  assert.equal(purchaseRequirement(currentPosition(empty, [], []), fixed), 0);
  const row = currentPosition(empty, [{ ...sale, reserved: 0 }], []);
  assert.equal(draftCoverage(row, fixed)?.uncoveredAfterBaseQuantity, 11);
});

test("draft coverage separates gap, excess and threshold crossing from confirmed supply", () => {
  for (const [quantity, remaining, excess, clears] of [
    [0, 50, 0, false],
    [10, 40, 0, false],
    [20, 30, 0, true],
    [30, 20, 0, true],
    [50, 0, 0, true],
    [60, 0, 10, true],
  ] as const) {
    const row = currentPosition(
      empty,
      [],
      quantity
        ? [
            {
              ...purchase,
              order: draft,
              received: 0,
              cancelled: 0,
              ordered: quantity,
            },
          ]
        : [],
    );
    const coverage = draftCoverage(row, target)!;
    assert.equal(row.balance, 0);
    assert.equal(coverage.required, 50);
    assert.equal(coverage.remaining, remaining);
    assert.equal(coverage.excess, excess);
    assert.equal(coverage.draftsClearTrigger, clears);
  }
});

test("confirmation moves quantities out of draft coverage without double counting", () => {
  const pending = { ...purchase, ordered: 30, cancelled: 0, received: 0 };
  const second = {
    ...pending,
    id: "other",
    orderId: "other",
    ordered: 5,
    order: draft,
  };
  const before = currentPosition(
    empty,
    [],
    [{ ...pending, order: draft }, second],
  );
  const after = currentPosition(empty, [], [pending, second]);
  assert.equal(draftCoverage(before, target)?.remaining, 15);
  assert.equal(after.incoming, 30);
  assert.equal(after.draftPurchases, 5);
  assert.deepEqual(
    draftCoverage(after, target)?.drafts.map((l) => l.orderId),
    ["other"],
  );
  assert.equal(purchaseRequirement(after, target), 0);
});

test("draft gap survives threshold crossing and positive gaps round after minimum", () => {
  const row = currentPosition(
    { ...empty, onHand: 10 },
    [],
    [{ ...purchase, order: draft, ordered: 15, received: 0, cancelled: 0 }],
  );
  const review = draftCoverage(row, target)!;
  assert.equal(review.draftsClearTrigger, true);
  assert.equal(review.remaining, 25);
  assert.equal(worksheetQuantity(review.remaining, 31, 6), 36);
  assert.equal(worksheetQuantity(0, 31, 6), 0);
  assert.equal(worksheetQuantity(24, 12, 6), 24);
  assert.throws(() => worksheetQuantity(1, 0, 0));
});

test("a count shortage stays visible even when incoming supply covers it", () => {
  const counted = { ...stock, onHand: 19 }; // 14 usable against 15 reserved
  const row = currentPosition(counted, [sale], [{ ...purchase, received: 19 }]);
  assert.equal(row.available, -1);
  assert.equal(row.unreservedDemand, 8);
  assert.equal(row.immediateShortage, 9);
  assert.equal(row.incoming, 9);
  assert.equal(row.balance, 0);
  assert.equal(row.belowMinimum, true);
  assert.equal(purchaseRequirement(row, { kind: "demand" }), 0);
  assert.throws(() => currentPosition({ ...stock, onHand: 4 }, [], []), RangeError);
  assert.throws(() => currentPosition(stock, [{ ...sale, reserved: 24 }], []), RangeError);
});
