import { describe, expect, test } from 'bun:test';
import { answerLedgerQuestion } from '../../lib/voiceAssistant.js';
import { computeEqualShares, computeLedger } from './ledger.ts';
import type { Expense, FlatMember, Settlement } from '../types.ts';

const MEMBERS: FlatMember[] = [
  { id: 'm1', name: 'Kunal', email: 'kunal@example.com', uid: 'u1', avatarColor: '#34D399' },
  { id: 'm2', name: 'Seema', email: 'seema@example.com', uid: 'u2', avatarColor: '#60A5FA' },
  { id: 'm3', name: 'Rohan', email: 'rohan@example.com', uid: 'u3', avatarColor: '#F472B6' },
];

const EXPENSES: Expense[] = [
  {
    id: 'e1',
    flatId: 'f1',
    title: 'BigBasket Groceries',
    category: 'Groceries',
    totalPaise: 300000, // ₹3,000 paid by Kunal -> Seema owes 1000, Rohan owes 1000
    date: '2026-12-10',
    aiExtracted: true,
    payers: [{ memberId: 'm1', amountPaise: 300000 }],
    shares: computeEqualShares(300000, ['m1', 'm2', 'm3']),
    createdBy: 'u1',
    createdAt: '2026-12-10T10:00:00Z',
  },
  {
    id: 'e2',
    flatId: 'f1',
    title: 'Swiggy Dinner',
    category: 'Food and Dining',
    totalPaise: 90000, // ₹900 paid by Seema -> 300 each
    date: '2026-12-15',
    aiExtracted: false,
    payers: [{ memberId: 'm2', amountPaise: 90000 }],
    shares: computeEqualShares(90000, ['m1', 'm2', 'm3']),
    createdBy: 'u2',
    createdAt: '2026-12-15T20:00:00Z',
  },
  {
    id: 'e3',
    flatId: 'f1',
    title: 'BESCOM Electricity',
    category: 'Utilities',
    totalPaise: 150000, // ₹1,500 in Nov paid by Kunal -> 500 each
    date: '2026-11-20',
    aiExtracted: true,
    payers: [{ memberId: 'm1', amountPaise: 150000 }],
    shares: computeEqualShares(150000, ['m1', 'm2', 'm3']),
    createdBy: 'u1',
    createdAt: '2026-11-20T12:00:00Z',
  },
];

const PENDING_SETTLEMENTS: Settlement[] = [
  {
    id: 's1',
    flatId: 'f1',
    fromMemberId: 'm2',
    toMemberId: 'm1',
    amountPaise: 90000,
    date: '2026-12-26',
    status: 'pending',
    acceptedByMemberIds: ['m2'],
    createdBy: 'u2',
    createdAt: '2026-12-26T10:00:00Z',
  },
];

const NOW = new Date('2026-12-27');

function ask(question: string, callerId = 'm1') {
  const ledger = computeLedger(MEMBERS, EXPENSES, PENDING_SETTLEMENTS, NOW);
  const callerBalance = ledger.balances.find((b) => b.memberId === callerId) || null;
  return answerLedgerQuestion({
    question,
    callerBalance,
    ledger,
    members: MEMBERS,
    expenses: EXPENSES,
    settlements: PENDING_SETTLEMENTS,
    customCategories: [],
    nowDate: NOW,
  });
}

describe('PaisaVasool Voice Assistant Intent Parser', () => {
  test('does NOT confuse "currently" with "Rent" category', () => {
    const ans = ask('Who currently owes the most?');
    expect(ans).toContain('Rohan');
    expect(ans).not.toContain('Rent');
  });

  test('answers "Who owes me money?" accurately for creditor', () => {
    const ans = ask('Who owes me money?', 'm1');
    expect(ans).toContain('₹2,700');
    expect(ans).toContain('Rohan');
    expect(ans).toContain('Seema');
  });

  test('handles Web Speech API homophone "who owns me money"', () => {
    const ans = ask('who owns me money', 'm1');
    expect(ans).toContain('₹2,700');
  });

  test('answers pairwise question "How much does Seema owe me?" (including fuzzy name "Sima")', () => {
    const exact = ask('How much does Seema owe me?', 'm1');
    expect(exact).toContain('Seema owes you ₹900');

    const fuzzy = ask('How much does Sima owe me?', 'm1');
    expect(fuzzy).toContain('Seema owes you ₹900');
  });

  test('answers category spend with timeframe without being hijacked by "monthly"', () => {
    const ans = ask('What is our monthly groceries spend this month?');
    expect(ans).toContain('Groceries');
    expect(ans).toContain('₹3,000');
  });

  test('answers last month spend accurately', () => {
    const ans = ask('How much did we spend last month?');
    expect(ans).toContain('₹1,500');
    expect(ans).toContain('November');
  });

  test('answers specific flatmate balance & upfront payments', () => {
    const bal = ask("What is Rohan's balance?");
    expect(bal).toContain('Rohan currently owes ₹1,800');

    const paid = ask('How much did Seema pay this month?');
    expect(paid).toContain('Seema paid ₹900');
  });

  test('answers pending settlements question', () => {
    const ans = ask('Are there any pending settlements?');
    expect(ans).toContain('Seema → Kunal');
    expect(ans).toContain('₹900');
  });

  test('answers merchant search and top expenses', () => {
    const swiggy = ask('How much did we spend on Swiggy?');
    expect(swiggy).toContain('₹900');

    const top = ask('What are our top expenses this month?');
    expect(top).toContain('BigBasket Groceries');
    expect(top).toContain('₹3,000');
  });

  test('identifies top spending category instead of falling through to top expenses', () => {
    const exactUserQuery = ask('what was the top category in which we spend the most amount of money');
    expect(exactUserQuery).toContain('top spending category');
    expect(exactUserQuery).toContain('Groceries');
    expect(exactUserQuery).toContain('₹3,000');
    expect(exactUserQuery).not.toContain('Top expenses');

    const thisMonthCat = ask('Which category did we spend the most on this month?');
    expect(thisMonthCat).toContain('top spending category this month is Groceries');
    expect(thisMonthCat).toContain('₹3,000');
  });

  test('identifies who paid the most bills by count vs by rupee value', () => {
    // Overall in EXPENSES: Kunal paid 2 bills (₹4,500), Seema paid 1 bill (₹900)
    const overallCount = ask('who has paid the most number of bills');
    expect(overallCount).toContain('Kunal');
    expect(overallCount).toContain('2 bills');
    expect(overallCount).toContain('₹4,500');

    // Scenario where Seema paid MORE bills by count (2 bills = ₹1,300) while Kunal paid MORE by value (1 bill = ₹3,000)
    const extraExpenses: Expense[] = [
      ...EXPENSES,
      {
        id: 'e4',
        flatId: 'f1',
        title: 'Zepto Milk & Snacks',
        category: 'Groceries',
        totalPaise: 40000, // ₹400 paid by Seema
        date: '2026-12-20',
        aiExtracted: false,
        payers: [{ memberId: 'm2', amountPaise: 40000 }],
        shares: computeEqualShares(40000, ['m1', 'm2', 'm3']),
        createdBy: 'u2',
        createdAt: '2026-12-20T09:00:00Z',
      },
    ];
    const ledger = computeLedger(MEMBERS, extraExpenses, PENDING_SETTLEMENTS, NOW);
    const callerBalance = ledger.balances.find((b) => b.memberId === 'm1') || null;

    const byCount = answerLedgerQuestion({
      question: 'who has paid the most number of bills this month',
      callerBalance,
      ledger,
      members: MEMBERS,
      expenses: extraExpenses,
      settlements: PENDING_SETTLEMENTS,
      customCategories: [],
      nowDate: NOW,
    });
    expect(byCount).toContain('Seema has paid the most bills this month with 2 bills');
    expect(byCount).toContain('₹1,300');
    expect(byCount).toContain('Kunal paid the highest amount at ₹3,000');

    const byValue = answerLedgerQuestion({
      question: 'who has paid the most money this month',
      callerBalance,
      ledger,
      members: MEMBERS,
      expenses: extraExpenses,
      settlements: PENDING_SETTLEMENTS,
      customCategories: [],
      nowDate: NOW,
    });
    expect(byValue).toContain('Kunal has paid the most this month with ₹3,000');
    expect(byValue).toContain('1 bill');
  });
});

