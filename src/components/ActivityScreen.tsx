import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  Receipt,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Expense, FlatGroup, Settlement } from '../types';
import { formatInr } from '../lib/ledger';

interface ActivityScreenProps {
  flat: FlatGroup;
  currentUid: string;
  expenses: Expense[];
  settlements: Settlement[];
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onDeleteSettlement: (settlementId: string) => Promise<void>;
}

type FeedItem =
  | { kind: 'expense'; date: string; createdAt: string; data: Expense }
  | { kind: 'settlement'; date: string; createdAt: string; data: Settlement };

export const ActivityScreen: React.FC<ActivityScreenProps> = ({
  flat,
  currentUid,
  expenses,
  settlements,
  onDeleteExpense,
  onDeleteSettlement,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | 'expenses' | 'settlements'>('all');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'owed' | 'owe'>('all');
  const [paidByFilter, setPaidByFilter] = useState<string>('all');
  const [splitWithFilter, setSplitWithFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const myMember = useMemo(
    () => flat.members.find((m) => m.uid === currentUid) || null,
    [flat.members, currentUid]
  );

  const memberNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of flat.members) map[m.id] = m.name;
    return map;
  }, [flat.members]);

  // Personal net delta for the logged-in user on a single activity item
  const getMyNetPaiseForItem = (item: FeedItem): number => {
    if (!myMember) return 0;
    if (item.kind === 'expense') {
      const paid = item.data.payers
        .filter((p) => p.memberId === myMember.id)
        .reduce((acc, p) => acc + p.amountPaise, 0);
      const owed = item.data.shares
        .filter((s) => s.memberId === myMember.id)
        .reduce((acc, s) => acc + s.amountPaise, 0);
      return paid - owed;
    }
    // Settlement
    if (item.data.fromMemberId === myMember.id) return item.data.amountPaise;
    if (item.data.toMemberId === myMember.id) return -item.data.amountPaise;
    return 0;
  };

  const hasActiveFilters =
    balanceFilter !== 'all' || paidByFilter !== 'all' || splitWithFilter !== 'all';

  const resetFilters = () => {
    setBalanceFilter('all');
    setPaidByFilter('all');
    setSplitWithFilter('all');
  };

  const feed: FeedItem[] = useMemo(() => {
    const items: FeedItem[] = [];
    if (typeFilter !== 'settlements') {
      for (const e of expenses) {
        items.push({ kind: 'expense', date: e.date, createdAt: e.createdAt, data: e });
      }
    }
    if (typeFilter !== 'expenses') {
      for (const s of settlements) {
        items.push({ kind: 'settlement', date: s.date, createdAt: s.createdAt, data: s });
      }
    }

    const filtered = items.filter((item) => {
      // 1. Paid by filter
      if (paidByFilter !== 'all') {
        if (item.kind === 'expense') {
          if (!item.data.payers.some((p) => p.memberId === paidByFilter && p.amountPaise > 0)) {
            return false;
          }
        } else if (item.data.fromMemberId !== paidByFilter) {
          return false;
        }
      }

      // 2. Split with filter
      if (splitWithFilter !== 'all') {
        if (item.kind === 'expense') {
          if (!item.data.shares.some((s) => s.memberId === splitWithFilter && s.amountPaise > 0)) {
            return false;
          }
        } else if (item.data.toMemberId !== splitWithFilter) {
          return false;
        }
      }

      // 3. Owed to me vs I owe filter (for logged-in user)
      if (balanceFilter !== 'all') {
        const myNet = getMyNetPaiseForItem(item);
        if (balanceFilter === 'owed' && myNet <= 0) return false;
        if (balanceFilter === 'owe' && myNet >= 0) return false;
      }

      return true;
    });

    return filtered.sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
  }, [
    expenses,
    settlements,
    typeFilter,
    paidByFilter,
    splitWithFilter,
    balanceFilter,
    myMember,
  ]);

  const filteredExpenseTotal = useMemo(
    () =>
      feed.reduce(
        (acc, item) => acc + (item.kind === 'expense' ? item.data.totalPaise : item.data.amountPaise),
        0
      ),
    [feed]
  );

  const handleDelete = async (item: FeedItem) => {
    setDeletingId(item.data.id);
    try {
      if (item.kind === 'expense') {
        await onDeleteExpense(item.data.id);
      } else {
        await onDeleteSettlement(item.data.id);
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="pb-safe-nav">
      <header className="bg-[#0F1412] text-[#F4F7F5] px-5 pt-6 pb-5 rounded-b-[28px]">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-xl font-extrabold">Activity</h1>
            <p className="text-xs text-[#9CA8A1] mt-0.5">
              Expense Register & transfers
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-[#9CA8A1]">
              {hasActiveFilters || typeFilter !== 'all' ? 'Filtered total' : 'All-time total'}
            </div>
            <div className="text-base font-extrabold tabular-nums text-[#D4F25E]">
              {formatInr(filteredExpenseTotal)}
            </div>
          </div>
        </div>

        {/* Type Filter Row */}
        <div className="flex gap-2 mt-4">
          {(['all', 'expenses', 'settlements'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setTypeFilter(tab)}
              className={`min-h-[34px] px-3.5 rounded-full text-xs font-bold capitalize transition cursor-pointer ${
                typeFilter === tab
                  ? 'bg-[#D4F25E] text-[#0F1412]'
                  : 'bg-[#18221D] text-[#9CA8A1] border border-[#26352E]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Owed to Me vs I Owe Quick Filter */}
        <div className="grid grid-cols-3 gap-1.5 mt-3 bg-[#18221D] p-1 rounded-xl border border-[#26352E]">
          <button
            type="button"
            onClick={() => setBalanceFilter('all')}
            className={`min-h-[34px] rounded-lg text-[11px] font-bold transition cursor-pointer ${
              balanceFilter === 'all'
                ? 'bg-[#F4F7F5] text-[#0F1412]'
                : 'text-[#9CA8A1] hover:text-white'
            }`}
          >
            All Activity
          </button>
          <button
            type="button"
            onClick={() => setBalanceFilter('owed')}
            className={`min-h-[34px] rounded-lg text-[11px] font-bold transition cursor-pointer ${
              balanceFilter === 'owed'
                ? 'bg-[#34D399] text-[#0F1412]'
                : 'text-[#34D399]/80 hover:text-[#34D399]'
            }`}
          >
            Owed to Me
          </button>
          <button
            type="button"
            onClick={() => setBalanceFilter('owe')}
            className={`min-h-[34px] rounded-lg text-[11px] font-bold transition cursor-pointer ${
              balanceFilter === 'owe'
                ? 'bg-[#FB7185] text-[#0F1412]'
                : 'text-[#FB7185]/80 hover:text-[#FB7185]'
            }`}
          >
            I Owe
          </button>
        </div>
      </header>

      <main className="px-4 pt-4 space-y-3">
        {/* Paid By & Split With Dropdown Filters */}
        <div className="bg-white border border-[#E4EAE6] rounded-2xl p-3.5 shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#5B6761] inline-flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              <span>Filter Activities</span>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-bold text-[#E11D48] inline-flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="filter-paid-by"
                className="block text-[11px] font-bold text-[#5B6761] mb-1"
              >
                Paid by
              </label>
              <select
                id="filter-paid-by"
                value={paidByFilter}
                onChange={(e) => setPaidByFilter(e.target.value)}
                className="w-full min-h-[40px] rounded-xl bg-[#F6F8F7] border border-[#D4DDD8] px-2.5 text-xs font-bold text-[#111815] focus:outline-none focus:border-[#0F1412]"
              >
                <option value="all">Anyone</option>
                {flat.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.uid === currentUid ? ' (You)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-split-with"
                className="block text-[11px] font-bold text-[#5B6761] mb-1"
              >
                Split with
              </label>
              <select
                id="filter-split-with"
                value={splitWithFilter}
                onChange={(e) => setSplitWithFilter(e.target.value)}
                className="w-full min-h-[40px] rounded-xl bg-[#F6F8F7] border border-[#D4DDD8] px-2.5 text-xs font-bold text-[#111815] focus:outline-none focus:border-[#0F1412]"
              >
                <option value="all">Anyone</option>
                {flat.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.uid === currentUid ? ' (You)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Feed */}
        {feed.length === 0 ? (
          <div className="bg-white border border-[#E4EAE6] rounded-2xl p-8 text-center">
            <Receipt className="w-8 h-8 text-[#9CA8A1] mx-auto mb-2" />
            <p className="text-sm font-bold text-[#111815]">
              {hasActiveFilters ? 'No matching activities' : 'Nothing logged here yet'}
            </p>
            <p className="text-xs text-[#5B6761] mt-1">
              {hasActiveFilters ? (
                'Try clearing your Paid by, Split with, or Owed/Owe filters.'
              ) : (
                <>
                  Tap <strong>+ Add Bill</strong> below to add your first flat expense.
                </>
              )}
            </p>
          </div>
        ) : (
          feed.map((item) => {
            const isOpen = expandedId === item.data.id;
            const canDelete =
              item.data.createdBy === currentUid || flat.createdBy === currentUid;

            if (item.kind === 'settlement') {
              const s = item.data;
              const fromName = memberNameById[s.fromMemberId] || 'Flatmate';
              const toName = memberNameById[s.toMemberId] || 'Flatmate';
              const isPending = s.status === 'pending';

              return (
                <div
                  key={`s-${s.id}`}
                  className={`bg-white border rounded-2xl p-4 shadow-xs ${
                    isPending ? 'border-[#FDE68A]' : 'border-[#E4EAE6]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isPending
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : 'bg-[#ECFDF5] text-[#059669]'
                        }`}
                      >
                        {isPending ? (
                          <Clock className="w-4 h-4" />
                        ) : (
                          <ArrowLeftRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#111815] truncate">
                          {fromName} paid {toName}
                        </div>
                        <div className="text-[11px] text-[#5B6761] flex items-center gap-1.5 mt-0.5">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              isPending
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#ECFDF5] text-[#059669]'
                            }`}
                          >
                            {isPending ? 'Pending accept' : 'Transfer'}
                          </span>
                          <span>{s.date}</span>
                        </div>
                        {s.note && (
                          <div className="text-[11px] text-[#5B6761] mt-0.5 truncate">
                            {s.note}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-sm font-extrabold tabular-nums ${
                          isPending ? 'text-[#92400E]' : 'text-[#059669]'
                        }`}
                      >
                        {formatInr(s.amountPaise)}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={deletingId === s.id}
                          onClick={() => handleDelete(item)}
                          aria-label="Delete settlement"
                          className="p-1.5 rounded-lg text-[#9CA8A1] hover:text-[#E11D48] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            const exp = item.data;
            const myDelta = getMyNetPaiseForItem(item);
            const payerText =
              exp.payers.length === 1
                ? `Paid by ${memberNameById[exp.payers[0].memberId] || 'Flatmate'}`
                : `Paid by ${exp.payers.length} flatmates`;

            return (
              <div
                key={`e-${exp.id}`}
                className="bg-white border border-[#E4EAE6] rounded-2xl overflow-hidden shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : exp.id)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-[#111815] truncate">
                        {exp.title}
                      </span>
                      {exp.aiExtracted && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#0F1412] text-[#D4F25E] shrink-0">
                          <Sparkles className="w-2.5 h-2.5" />
                          Scanned
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#5B6761] mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold text-[#111815] bg-[#F6F8F7] border border-[#E4EAE6] px-2 py-0.5 rounded-full">
                        {exp.category}
                      </span>
                      <span>{payerText}</span>
                      <span>·</span>
                      <span>{exp.date}</span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-extrabold tabular-nums text-[#111815]">
                        {formatInr(exp.totalPaise)}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-[#5B6761]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#5B6761]" />
                      )}
                    </div>
                    {myDelta > 0 && (
                      <span className="text-[10px] font-extrabold tabular-nums px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669]">
                        Owed {formatInr(myDelta)}
                      </span>
                    )}
                    {myDelta < 0 && (
                      <span className="text-[10px] font-extrabold tabular-nums px-2 py-0.5 rounded-full bg-[#FFF1F2] text-[#E11D48]">
                        You owe {formatInr(-myDelta)}
                      </span>
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-[#EFF3F0] bg-[#FAFBFB] px-4 py-3 space-y-3 text-xs">
                    {exp.note && <p className="text-[#5B6761] italic">“{exp.note}”</p>}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#5B6761] mb-1">
                          Paid Upfront
                        </div>
                        {exp.payers.map((p) => (
                          <div
                            key={p.memberId}
                            className="flex justify-between py-0.5 text-[#111815]"
                          >
                            <span>{memberNameById[p.memberId] || 'Flatmate'}</span>
                            <span className="font-bold tabular-nums">
                              {formatInr(p.amountPaise)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#5B6761] mb-1">
                          Split Shares
                        </div>
                        {exp.shares.map((s) => (
                          <div
                            key={s.memberId}
                            className="flex justify-between py-0.5 text-[#111815]"
                          >
                            <span>{memberNameById[s.memberId] || 'Flatmate'}</span>
                            <span className="font-bold tabular-nums">
                              {formatInr(s.amountPaise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {canDelete && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          disabled={deletingId === exp.id}
                          onClick={() => handleDelete(item)}
                          className="min-h-[34px] px-3 rounded-full bg-[#FFF1F2] text-[#E11D48] font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{deletingId === exp.id ? 'Removing...' : 'Delete Expense'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </main>
    </div>
  );
};
