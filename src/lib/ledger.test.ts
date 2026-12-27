import { describe, expect, test } from 'bun:test';
import {
  computeEqualShares,
  computeLedger,
  computeSharesFromPercentages,
  formatInr,
  paiseToPercentString,
  parseInrToPaise,
  validateExpenseSplits,
} from './ledger.ts';
import type { Expense, FlatMember, Settlement } from '../types.ts';

const MEMBERS: FlatMember[] = [
  { id: 'm1', name: 'Aarav', email: 'aarav@example.com', uid: 'u1', avatarColor: '#34D399' },
  { id: 'm2', name: 'Rohan', email: 'rohan@example.com', uid: 'u2', avatarColor: '#60A5FA' },
  { id: 'm3', name: 'Priya', email: 'priya@example.com', uid: 'u3', avatarColor: '#F472B6' },
  { id: 'm4', name: 'Kabir', email: 'kabir@example.com', uid: 'u4', avatarColor: '#FBBF24' },
];

describe('PaisaVasool Deterministic Accounting Engine', () => {
  test('parses INR strings safely to integer paise with zero drift', () => {
    expect(parseInrToPaise('₹1,250.50')).toBe(125050);
    expect(parseInrToPaise('100')).toBe(10000);
    expect(parseInrToPaise(19.99)).toBe(1999);
    expect(formatInr(125050)).toBe('₹1,250.50');
    expect(formatInr(-50000, { signed: true })).toBe('-₹500');
  });

  test('equal shares distribute odd paise cleanly and sum exactly to total', () => {
    const shares = computeEqualShares(10000, ['m1', 'm2', 'm3']);
    expect(shares.map((s) => s.amountPaise)).toEqual([3334, 3333, 3333]);
    expect(shares.reduce((a, b) => a + b.amountPaise, 0)).toBe(10000);
  });

  test('percentage shares allocate exact integer paise totaling 100% with zero drift', () => {
    const shares = computeSharesFromPercentages(100000, [
      { memberId: 'm1', percent: 50 },
      { memberId: 'm2', percent: 30 },
      { memberId: 'm3', percent: 20 },
    ]);
    expect(shares.map((s) => s.amountPaise)).toEqual([50000, 30000, 20000]);

    // Repeating thirds (33.33 / 33.33 / 33.34) on ₹100.00 must still sum to 10000 paise
    const thirds = computeSharesFromPercentages(10000, [
      { memberId: 'm1', percent: 33.33 },
      { memberId: 'm2', percent: 33.33 },
      { memberId: 'm3', percent: 33.34 },
    ]);
    expect(thirds.reduce((a, b) => a + b.amountPaise, 0)).toBe(10000);
    expect(paiseToPercentString(25000, 100000)).toBe('25');
    expect(paiseToPercentString(3333, 10000)).toBe('33.33');
  });

  test('handles multi-payer + unequal splits and maintains zero-sum invariant', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        flatId: 'f1',
        title: 'Flat Rent',
        category: 'Rent',
        totalPaise: 4000000, // ₹40,000
        date: '2026-12-01',
        aiExtracted: false,
        payers: [
          { memberId: 'm1', amountPaise: 2500000 }, // Aarav paid ₹25,000
          { memberId: 'm2', amountPaise: 1500000 }, // Rohan paid ₹15,000
        ],
        shares: [
          { memberId: 'm1', amountPaise: 1200000 }, // Master room ₹12,000
          { memberId: 'm2', amountPaise: 1000000 }, // ₹10,000
          { memberId: 'm3', amountPaise: 1000000 }, // ₹10,000
          { memberId: 'm4', amountPaise: 800000 }, // ₹8,000
        ],
        createdBy: 'u1',
        createdAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 'e2',
        flatId: 'f1',
        title: 'BigBasket Groceries',
        category: 'Groceries',
        totalPaise: 240000, // ₹2,400
        date: '2026-12-05',
        aiExtracted: true,
        payers: [{ memberId: 'm3', amountPaise: 240000 }], // Priya paid ₹2,400
        shares: computeEqualShares(240000, ['m1', 'm2', 'm3', 'm4']), // ₹600 each
        createdBy: 'u3',
        createdAt: '2026-12-05T12:00:00Z',
      },
    ];

    const validation = validateExpenseSplits(
      expenses[0].totalPaise,
      expenses[0].payers,
      expenses[0].shares
    );
    expect(validation.valid).toBe(true);

    const summary = computeLedger(MEMBERS, expenses, [], new Date('2026-12-20'));
    expect(summary.zeroSumCheckPaise).toBe(0);

    const byId = Object.fromEntries(summary.balances.map((b) => [b.memberId, b.netBalancePaise]));
    // Aarav: +25000 - 12000 - 600 = +12400
    expect(byId.m1).toBe(1240000);
    // Rohan: +15000 - 10000 - 600 = +4400
    expect(byId.m2).toBe(440000);
    // Priya: +2400 - 10000 - 600 = -8200
    expect(byId.m3).toBe(-820000);
    // Kabir: 0 - 8000 - 600 = -8600
    expect(byId.m4).toBe(-860000);

    // Minimum transfer plan brings every balance to 0
    expect(summary.transfers.length).toBeLessThanOrEqual(3);
    const afterTransfers: Record<string, number> = { ...byId };
    for (const t of summary.transfers) {
      afterTransfers[t.fromMemberId] += t.amountPaise;
      afterTransfers[t.toMemberId] -= t.amountPaise;
    }
    expect(Object.values(afterTransfers).every((v) => v === 0)).toBe(true);

    // Next-payer recommendation must select the highest debtor (Kabir, owes ₹8,600)
    expect(summary.nextPayer?.memberId).toBe('m4');
    expect(summary.nextPayer?.allSettled).toBe(false);
  });

  test('recording separate settlement transactions reduces balances accurately to zero', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        flatId: 'f1',
        title: 'Wi-Fi Bill',
        category: 'Wi-Fi',
        totalPaise: 120000,
        date: '2026-12-10',
        aiExtracted: true,
        payers: [{ memberId: 'm1', amountPaise: 120000 }],
        shares: computeEqualShares(120000, ['m1', 'm2', 'm3']),
        createdBy: 'u1',
        createdAt: '2026-12-10T10:00:00Z',
      },
    ];

    const settlements: Settlement[] = [
      {
        id: 's1',
        flatId: 'f1',
        fromMemberId: 'm2',
        toMemberId: 'm1',
        amountPaise: 40000,
        date: '2026-12-11',
        createdBy: 'u2',
        createdAt: '2026-12-11T10:00:00Z',
      },
      {
        id: 's2',
        flatId: 'f1',
        fromMemberId: 'm3',
        toMemberId: 'm1',
        amountPaise: 40000,
        date: '2026-12-12',
        createdBy: 'u3',
        createdAt: '2026-12-12T10:00:00Z',
      },
    ];

    const summary = computeLedger(MEMBERS.slice(0, 3), expenses, settlements, new Date('2026-12-20'));
    expect(summary.zeroSumCheckPaise).toBe(0);
    expect(summary.transfers).toEqual([]);
    expect(summary.balances.every((b) => b.netBalancePaise === 0)).toBe(true);
    expect(summary.nextPayer?.allSettled).toBe(true);
  });

  test('custom partial transfer between flatmates updates remaining balances accurately', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        flatId: 'f1',
        title: 'Groceries',
        category: 'Groceries',
        totalPaise: 100000, // ₹1,000 paid by m1, split equally with m2 (m2 owes ₹500)
        date: '2026-12-27',
        aiExtracted: false,
        payers: [{ memberId: 'm1', amountPaise: 100000 }],
        shares: computeEqualShares(100000, ['m1', 'm2']),
        createdBy: 'u1',
        createdAt: '2026-12-27T08:00:00Z',
      },
    ];

    const customSettlements: Settlement[] = [
      {
        id: 's-custom',
        flatId: 'f1',
        fromMemberId: 'm2',
        toMemberId: 'm1',
        amountPaise: 30000, // Custom partial transfer of ₹300 instead of ₹500
        date: '2026-12-27',
        note: 'Partial UPI',
        createdBy: 'u2',
        createdAt: '2026-12-27T09:00:00Z',
      },
    ];

    const summary = computeLedger(
      MEMBERS.slice(0, 2),
      expenses,
      customSettlements,
      new Date('2026-12-27')
    );
    expect(summary.zeroSumCheckPaise).toBe(0);
    expect(summary.transfers).toHaveLength(1);
    expect(summary.transfers[0].fromMemberId).toBe('m2');
    expect(summary.transfers[0].toMemberId).toBe('m1');
    expect(summary.transfers[0].amountPaise).toBe(20000); // ₹200 remaining
  });

  test('pending two-party settlements do not change balances until confirmed', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        flatId: 'f1',
        title: 'Electricity',
        category: 'Utilities',
        totalPaise: 100000,
        date: '2026-12-27',
        aiExtracted: false,
        payers: [{ memberId: 'm1', amountPaise: 100000 }],
        shares: computeEqualShares(100000, ['m1', 'm2']),
        createdBy: 'u1',
        createdAt: '2026-12-27T08:00:00Z',
      },
    ];

    const pending: Settlement[] = [
      {
        id: 's-pending',
        flatId: 'f1',
        fromMemberId: 'm2',
        toMemberId: 'm1',
        amountPaise: 50000,
        date: '2026-12-27',
        status: 'pending',
        acceptedByMemberIds: ['m2'],
        createdBy: 'u2',
        createdAt: '2026-12-27T09:00:00Z',
      },
    ];

    const beforeConfirm = computeLedger(MEMBERS.slice(0, 2), expenses, pending);
    expect(beforeConfirm.transfers).toHaveLength(1);
    expect(beforeConfirm.transfers[0].amountPaise).toBe(50000);

    const confirmed: Settlement[] = [
      { ...pending[0], status: 'confirmed', acceptedByMemberIds: ['m2', 'm1'] },
    ];
    const afterConfirm = computeLedger(MEMBERS.slice(0, 2), expenses, confirmed);
    expect(afterConfirm.transfers).toEqual([]);
    expect(afterConfirm.balances.every((b) => b.netBalancePaise === 0)).toBe(true);
  });

  test('rejects mismatched payer or share sums', () => {
    const bad = validateExpenseSplits(
      10000,
      [{ memberId: 'm1', amountPaise: 9000 }],
      [{ memberId: 'm1', amountPaise: 10000 }]
    );
    expect(bad.valid).toBe(false);
  });
});
