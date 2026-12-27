import {
  AnalyticsSnapshot,
  Expense,
  FlatMember,
  LedgerSummary,
  MemberBalance,
  NextPayerRecommendation,
  Settlement,
  SplitEntry,
  Transfer,
} from '../types.ts';

export function parseInrToPaise(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return 0;
    return Math.round(input * 100);
  }
  const cleaned = input.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function paiseToInrString(paise: number): string {
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}

export function formatInr(
  paise: number,
  options?: { signed?: boolean; forceDecimals?: boolean }
): string {
  const absPaise = Math.abs(Math.round(paise));
  const hasPaise = absPaise % 100 !== 0;
  const rupees = absPaise / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: options?.forceDecimals || hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rupees);

  if (options?.signed) {
    if (paise > 0) return `+₹${formatted}`;
    if (paise < 0) return `-₹${formatted}`;
    return '₹0';
  }
  return paise < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function computeEqualShares(totalPaise: number, memberIds: string[]): SplitEntry[] {
  const safeTotal = Math.max(0, Math.round(totalPaise));
  if (memberIds.length === 0) return [];
  const base = Math.floor(safeTotal / memberIds.length);
  const remainder = safeTotal % memberIds.length;
  return memberIds.map((memberId, index) => ({
    memberId,
    amountPaise: base + (index < remainder ? 1 : 0),
  }));
}

export function paiseToPercentString(amountPaise: number, totalPaise: number): string {
  if (totalPaise <= 0 || amountPaise <= 0) return '';
  const pct = Math.round((amountPaise / totalPaise) * 10000) / 100;
  return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/\.?0+$/, '');
}

export function computeSharesFromPercentages(
  totalPaise: number,
  entries: Array<{ memberId: string; percent: number }>
): SplitEntry[] {
  const safeTotal = Math.max(0, Math.round(totalPaise));
  const active = entries.filter((e) => Number.isFinite(e.percent) && e.percent > 0);
  if (safeTotal === 0 || active.length === 0) return [];

  const percentSum = active.reduce((acc, e) => acc + e.percent, 0);
  const exactSum = Math.abs(percentSum - 100) <= 0.01;

  const raw = active.map((e, index) => {
    const exactPaise = exactSum
      ? (safeTotal * e.percent) / percentSum
      : (safeTotal * e.percent) / 100;
    const floored = Math.floor(exactPaise);
    return {
      memberId: e.memberId,
      floored,
      fraction: exactPaise - floored,
      index,
    };
  });

  if (exactSum) {
    let remainder = safeTotal - raw.reduce((acc, r) => acc + r.floored, 0);
    const byFraction = [...raw].sort(
      (a, b) => b.fraction - a.fraction || a.index - b.index
    );
    for (let i = 0; i < byFraction.length && remainder > 0; i++) {
      byFraction[i].floored += 1;
      remainder -= 1;
    }
  }

  return raw
    .map((r) => ({ memberId: r.memberId, amountPaise: r.floored }))
    .filter((s) => s.amountPaise > 0);
}

export function validateExpenseSplits(
  totalPaise: number,
  payers: SplitEntry[],
  shares: SplitEntry[]
): { valid: boolean; error?: string } {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
    return { valid: false, error: 'Total amount must be greater than ₹0.' };
  }
  const activePayers = payers.filter((p) => p.amountPaise > 0);
  if (activePayers.length === 0) {
    return { valid: false, error: 'At least one payer must pay a positive amount.' };
  }
  for (const p of payers) {
    if (!Number.isInteger(p.amountPaise) || p.amountPaise < 0) {
      return { valid: false, error: 'Payer amounts must be valid non-negative values.' };
    }
  }
  const payerSum = payers.reduce((acc, p) => acc + p.amountPaise, 0);
  if (payerSum !== totalPaise) {
    return {
      valid: false,
      error: `Payers total (${formatInr(payerSum)}) must equal bill total (${formatInr(totalPaise)}).`,
    };
  }

  const activeShares = shares.filter((s) => s.amountPaise > 0);
  if (activeShares.length === 0) {
    return { valid: false, error: 'Select at least one flatmate to split this bill.' };
  }
  for (const s of shares) {
    if (!Number.isInteger(s.amountPaise) || s.amountPaise < 0) {
      return { valid: false, error: 'Split shares must be valid non-negative values.' };
    }
  }
  const shareSum = shares.reduce((acc, s) => acc + s.amountPaise, 0);
  if (shareSum !== totalPaise) {
    return {
      valid: false,
      error: `Split shares total (${formatInr(shareSum)}) must equal bill total (${formatInr(totalPaise)}).`,
    };
  }

  return { valid: true };
}

export function computeMinimumTransfers(balances: MemberBalance[]): Transfer[] {
  const debtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .map((b) => ({
      memberId: b.memberId,
      name: b.name,
      remaining: -b.netBalancePaise,
    }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const creditors = balances
    .filter((b) => b.netBalancePaise > 0)
    .map((b) => ({
      memberId: b.memberId,
      name: b.name,
      remaining: b.netBalancePaise,
    }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleAmount = Math.min(debtor.remaining, creditor.remaining);

    if (settleAmount > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        fromName: debtor.name,
        toMemberId: creditor.memberId,
        toName: creditor.name,
        amountPaise: settleAmount,
      });
      debtor.remaining -= settleAmount;
      creditor.remaining -= settleAmount;
    }

    if (debtor.remaining === 0) i++;
    if (creditor.remaining === 0) j++;
  }

  return transfers;
}

export function computeNextPayerRecommendation(
  balances: MemberBalance[]
): NextPayerRecommendation | null {
  if (balances.length === 0) return null;

  const debtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .sort((a, b) => a.netBalancePaise - b.netBalancePaise || a.name.localeCompare(b.name));

  if (debtors.length > 0) {
    const top = debtors[0];
    const owesFormatted = formatInr(-top.netBalancePaise);
    return {
      memberId: top.memberId,
      memberName: top.name,
      currentBalancePaise: top.netBalancePaise,
      allSettled: false,
      reason: `${top.name} currently owes ${owesFormatted}. Paying the next shared bill offsets that balance directly and cuts down extra transfers.`,
    };
  }

  const leastPaid = [...balances].sort(
    (a, b) => a.totalPaidPaise - b.totalPaidPaise || a.name.localeCompare(b.name)
  )[0];

  return {
    memberId: leastPaid.memberId,
    memberName: leastPaid.name,
    currentBalancePaise: 0,
    allSettled: true,
    reason: `Everyone is settled at ₹0. ${leastPaid.name} has paid the least upfront so far and is a fair pick for the next bill.`,
  };
}

export function computeAnalyticsSnapshot(
  balances: MemberBalance[],
  expenses: Expense[],
  settlements: Settlement[],
  nowDate: Date = new Date()
): AnalyticsSnapshot {
  const yyyy = nowDate.getFullYear();
  const mm = String(nowDate.getMonth() + 1).padStart(2, '0');
  const currentMonthKey = `${yyyy}-${mm}`;

  const monthlyMap = new Map<string, number>();
  const categoryTotalsAllTime: Record<string, number> = {};
  const categoryTotalsThisMonth: Record<string, number> = {};
  let thisMonthTotalPaise = 0;
  let biggestExpenseThisMonth: AnalyticsSnapshot['biggestExpenseThisMonth'] = null;

  for (const exp of expenses) {
    const monthKey = (exp.date || '').slice(0, 7) || currentMonthKey;
    monthlyMap.set(monthKey, (monthlyMap.get(monthKey) ?? 0) + exp.totalPaise);
    categoryTotalsAllTime[exp.category] =
      (categoryTotalsAllTime[exp.category] ?? 0) + exp.totalPaise;

    if (monthKey === currentMonthKey) {
      thisMonthTotalPaise += exp.totalPaise;
      categoryTotalsThisMonth[exp.category] =
        (categoryTotalsThisMonth[exp.category] ?? 0) + exp.totalPaise;
      if (!biggestExpenseThisMonth || exp.totalPaise > biggestExpenseThisMonth.amountPaise) {
        biggestExpenseThisMonth = {
          title: exp.title,
          amountPaise: exp.totalPaise,
          category: exp.category,
          date: exp.date,
        };
      }
    }
  }

  const monthlyTotals = Array.from(monthlyMap.entries())
    .map(([month, totalPaise]) => ({ month, totalPaise }))
    .sort((a, b) => b.month.localeCompare(a.month));

  const totalAllExpenses = monthlyTotals.reduce((acc, m) => acc + m.totalPaise, 0);
  const monthCount = monthlyTotals.length;
  const averageMonthlySpendPaise =
    monthCount > 0 ? Math.round(totalAllExpenses / monthCount) : 0;

  const sortedDebtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .sort((a, b) => a.netBalancePaise - b.netBalancePaise);
  const sortedCreditors = balances
    .filter((b) => b.netBalancePaise > 0)
    .sort((a, b) => b.netBalancePaise - a.netBalancePaise);

  return {
    currentMonthKey,
    thisMonthTotalPaise,
    averageMonthlySpendPaise,
    monthCount,
    monthlyTotals,
    categoryTotalsAllTime,
    categoryTotalsThisMonth,
    highestDebtor: sortedDebtors[0]
      ? {
          memberId: sortedDebtors[0].memberId,
          name: sortedDebtors[0].name,
          owesPaise: -sortedDebtors[0].netBalancePaise,
        }
      : null,
    highestCreditor: sortedCreditors[0]
      ? {
          memberId: sortedCreditors[0].memberId,
          name: sortedCreditors[0].name,
          owedPaise: sortedCreditors[0].netBalancePaise,
        }
      : null,
    biggestExpenseThisMonth,
    totalExpenseCount: expenses.length,
    totalSettlementCount: settlements.length,
  };
}

export function computeLedger(
  members: FlatMember[],
  expenses: Expense[],
  settlements: Settlement[],
  nowDate: Date = new Date()
): LedgerSummary {
  const map = new Map<string, MemberBalance>();

  for (const m of members) {
    map.set(m.id, {
      memberId: m.id,
      name: m.name,
      email: m.email,
      uid: m.uid,
      avatarColor: m.avatarColor,
      totalPaidPaise: 0,
      totalOwedPaise: 0,
      settlementsPaidPaise: 0,
      settlementsReceivedPaise: 0,
      netBalancePaise: 0,
    });
  }

  for (const exp of expenses) {
    for (const p of exp.payers) {
      const entry = map.get(p.memberId);
      if (entry) entry.totalPaidPaise += p.amountPaise;
    }
    for (const s of exp.shares) {
      const entry = map.get(s.memberId);
      if (entry) entry.totalOwedPaise += s.amountPaise;
    }
  }

  const confirmedSettlements = settlements.filter(
    (st) => !st.status || st.status === 'confirmed'
  );

  for (const st of confirmedSettlements) {
    const from = map.get(st.fromMemberId);
    const to = map.get(st.toMemberId);
    if (from && to && st.amountPaise > 0) {
      from.settlementsPaidPaise += st.amountPaise;
      to.settlementsReceivedPaise += st.amountPaise;
    }
  }

  const balances = Array.from(map.values()).map((entry) => ({
    ...entry,
    netBalancePaise:
      entry.totalPaidPaise -
      entry.totalOwedPaise +
      entry.settlementsPaidPaise -
      entry.settlementsReceivedPaise,
  }));

  balances.sort((a, b) => b.netBalancePaise - a.netBalancePaise || a.name.localeCompare(b.name));

  const zeroSumCheckPaise = balances.reduce((acc, b) => acc + b.netBalancePaise, 0);
  const transfers = computeMinimumTransfers(balances);
  const nextPayer = computeNextPayerRecommendation(balances);
  const analytics = computeAnalyticsSnapshot(balances, expenses, confirmedSettlements, nowDate);

  return {
    balances,
    transfers,
    nextPayer,
    analytics,
    zeroSumCheckPaise,
  };
}
