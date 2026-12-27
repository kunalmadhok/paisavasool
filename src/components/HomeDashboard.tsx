import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  HelpCircle,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  Share2,
  TrendingUp,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  Expense,
  FlatGroup,
  LedgerSummary,
  MemberBalance,
  Settlement,
  Transfer,
} from '../types';
import { formatInr, parseInrToPaise } from '../lib/ledger';
import { getAuthHeader, signOutUser } from '../firebase';

interface HomeDashboardProps {
  flat: FlatGroup;
  currentUid: string;
  ledger: LedgerSummary;
  expenses: Expense[];
  settlements: Settlement[];
  onRecordSettlement: (
    transfer: Transfer,
    customNote?: string,
    isFullMarkPaid?: boolean
  ) => Promise<void>;
  onAcceptSettlement: (settlementId: string) => Promise<void>;
  onDeclineSettlement: (settlementId: string) => Promise<void>;
  onOpenAddBill: () => void;
  onReplayTour: () => void;
  onToast: (msg: string) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  flat,
  currentUid,
  ledger,
  expenses,
  settlements,
  onRecordSettlement,
  onAcceptSettlement,
  onDeclineSettlement,
  onOpenAddBill,
  onReplayTour,
  onToast,
}) => {
  const [copied, setCopied] = useState(false);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [actionSettlementId, setActionSettlementId] = useState<string | null>(null);

  // Add flatmate state (in bottom footer card)
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [memberErr, setMemberErr] = useState<string | null>(null);

  // Custom transfer state
  const [showCustomTransfer, setShowCustomTransfer] = useState(false);
  const [customFromId, setCustomFromId] = useState('');
  const [customToId, setCustomToId] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [customErr, setCustomErr] = useState<string | null>(null);
  const [savingCustom, setSavingCustom] = useState(false);

  // Payment reminder sheet state (ONLY for people who owe YOU money)
  const [reminderTransfer, setReminderTransfer] = useState<Transfer | null>(null);
  const [remindedKeys, setRemindedKeys] = useState<Record<string, boolean>>({});

  const myBalance: MemberBalance | undefined = ledger.balances.find(
    (b) => b.uid === currentUid
  );
  const myMember = flat.members.find((m) => m.uid === currentUid);
  const net = myBalance?.netBalancePaise ?? 0;

  const memberById = useMemo(() => {
    const map: Record<string, (typeof flat.members)[number]> = {};
    for (const m of flat.members) map[m.id] = m;
    return map;
  }, [flat.members]);

  const pendingSettlements = useMemo(
    () => settlements.filter((s) => s.status === 'pending'),
    [settlements]
  );

  // Top expenses this month (replaces Flatmate Balances Card)
  const currentMonthKey = ledger.analytics.currentMonthKey;
  const currentMonthLabel = useMemo(() => {
    const [year, month] = currentMonthKey.split('-');
    const d = new Date(Number(year), Number(month) - 1, 1);
    return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }, [currentMonthKey]);

  const topExpensesThisMonth = useMemo(() => {
    return expenses
      .filter((e) => (e.date || '').slice(0, 7) === currentMonthKey)
      .sort((a, b) => b.totalPaise - a.totalPaise || b.date.localeCompare(a.date))
      .slice(0, 5);
  }, [expenses, currentMonthKey]);

  const maxTopExpensePaise = topExpensesThisMonth[0]?.totalPaise || 1;

  const openCustomTransferForm = () => {
    if (!showCustomTransfer && flat.members.length >= 2) {
      const defaultFrom =
        ledger.transfers[0]?.fromMemberId ||
        myBalance?.memberId ||
        flat.members[0].id;
      const defaultTo =
        ledger.transfers[0]?.toMemberId ||
        flat.members.find((m) => m.id !== defaultFrom)?.id ||
        flat.members[1].id;
      setCustomFromId(defaultFrom);
      setCustomToId(defaultTo);
      setCustomAmount('');
      setCustomNote('');
      setCustomErr(null);
    }
    setShowCustomTransfer((v) => !v);
  };

  const handleSaveCustomTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomErr(null);
    const amountPaise = parseInrToPaise(customAmount);
    if (!customFromId || !customToId) {
      setCustomErr('Select both flatmates.');
      return;
    }
    if (customFromId === customToId) {
      setCustomErr('Sender and receiver must be different flatmates.');
      return;
    }
    if (amountPaise <= 0) {
      setCustomErr('Enter an amount greater than ₹0.');
      return;
    }

    const fromMember = flat.members.find((m) => m.id === customFromId);
    const toMember = flat.members.find((m) => m.id === customToId);
    if (!fromMember || !toMember) {
      setCustomErr('Selected flatmate not found.');
      return;
    }

    setSavingCustom(true);
    try {
      await onRecordSettlement(
        {
          fromMemberId: fromMember.id,
          fromName: fromMember.name,
          toMemberId: toMember.id,
          toName: toMember.name,
          amountPaise,
        },
        customNote,
        false
      );
      setShowCustomTransfer(false);
      setCustomAmount('');
      setCustomNote('');
    } catch (err) {
      setCustomErr(err instanceof Error ? err.message : 'Could not record transfer.');
    } finally {
      setSavingCustom(false);
    }
  };

  const handleCopyInvite = async () => {
    const shareUrl = `${window.location.origin}/?join=${flat.inviteCode}`;
    const text = `Join ${flat.name} on PaisaVasool! Code: ${flat.inviteCode} — ${shareUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onToast(`Invite copied (Code: ${flat.inviteCode})`);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onToast(`Invite code: ${flat.inviteCode}`);
    }
  };

  const handleMarkPaid = async (transfer: Transfer) => {
    const key = `${transfer.fromMemberId}->${transfer.toMemberId}`;
    setSettlingKey(key);
    try {
      await onRecordSettlement(transfer, undefined, true);
    } finally {
      setSettlingKey(null);
    }
  };

  const handleAccept = async (settlementId: string) => {
    setActionSettlementId(settlementId);
    try {
      await onAcceptSettlement(settlementId);
    } finally {
      setActionSettlementId(null);
    }
  };

  const handleDecline = async (settlementId: string) => {
    setActionSettlementId(settlementId);
    try {
      await onDeclineSettlement(settlementId);
    } finally {
      setActionSettlementId(null);
    }
  };

  const handleAddFlatmate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) {
      setMemberErr('Enter flatmate name.');
      return;
    }
    setAddingMember(true);
    setMemberErr(null);
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/flats/members', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          flatId: flat.id,
          name: memberName.trim(),
          email: memberEmail.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not add flatmate.');
      setMemberName('');
      setMemberEmail('');
      setShowAddMember(false);
      onToast(`${data.member.name} added to ${flat.name}`);
    } catch (err) {
      setMemberErr(err instanceof Error ? err.message : 'Failed to add flatmate.');
    } finally {
      setAddingMember(false);
    }
  };

  const buildReminderMessage = (t: Transfer) => {
    const amountStr = formatInr(t.amountPaise);
    const senderName = myMember?.name || 'your flatmate';
    return `Hi ${t.fromName}, friendly reminder from PaisaVasool (${flat.name}): please settle ${amountStr} owed to ${senderName} when you get a chance. Thanks!`;
  };

  const markReminded = (t: Transfer, channelLabel: string) => {
    const key = `${t.fromMemberId}->${t.toMemberId}`;
    setRemindedKeys((prev) => ({ ...prev, [key]: true }));
    onToast(`Reminder opened via ${channelLabel} for ${t.fromName}`);
    setReminderTransfer(null);
  };

  return (
    <div className="pb-safe-nav">
      {/* Bold Dark Hero Card (Splitkaro-inspired) — Next Bill Suggestion removed */}
      <header className="bg-[#0F1412] text-[#F4F7F5] px-5 pt-5 pb-6 rounded-b-[28px] shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-[#D4F25E]" />
              <span className="text-xs font-semibold text-[#9CA8A1] truncate">
                {flat.name} · Code {flat.inviteCode}
              </span>
            </div>
            <p className="text-[11px] text-[#7D8C84] mt-0.5 truncate">
              Signed in as {myBalance?.name || 'Flatmate'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onReplayTour}
              aria-label="App guide"
              title="Take quick tour"
              className="min-w-[36px] min-h-[36px] rounded-full bg-[#18221D] border border-[#283830] text-[#9CA8A1] hover:text-[#D4F25E] flex items-center justify-center cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="min-h-[36px] px-3 rounded-full bg-[#18221D] border border-[#283830] text-xs font-semibold text-[#F4F7F5] hover:border-[#D4F25E] transition flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-[#D4F25E]" />
                  <span>Invite</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => signOutUser()}
              aria-label="Sign out"
              className="min-w-[36px] min-h-[36px] rounded-full bg-[#18221D] border border-[#283830] text-[#9CA8A1] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Personal Net Position & Flat Spend This Month */}
        <div className="mt-5 flex items-end justify-between gap-3">
          <div data-tour="net-position" className="rounded-xl p-1 -m-1">
            <div className="text-xs font-medium text-[#9CA8A1]">Your net position</div>
            <div className="mt-1">
              {net < 0 ? (
                <div>
                  <div className="text-3xl font-extrabold tracking-tight tabular-nums text-[#FB7185]">
                    {formatInr(-net)}
                  </div>
                  <span className="inline-flex items-center mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FB7185]/15 text-[#FB7185]">
                    You owe the flat
                  </span>
                </div>
              ) : net > 0 ? (
                <div>
                  <div className="text-3xl font-extrabold tracking-tight tabular-nums text-[#34D399]">
                    {formatInr(net)}
                  </div>
                  <span className="inline-flex items-center mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#34D399]/15 text-[#34D399]">
                    Flatmates owe you
                  </span>
                </div>
              ) : (
                <div>
                  <div className="text-3xl font-extrabold tracking-tight tabular-nums text-[#34D399]">
                    ₹0
                  </div>
                  <span className="inline-flex items-center mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#34D399]/15 text-[#34D399]">
                    All settled up
                  </span>
                </div>
              )}
            </div>
          </div>

          <div
            data-tour="flat-spend"
            className="text-right rounded-xl bg-[#18221D] border border-[#26352E] px-3.5 py-2.5 shrink-0"
          >
            <div className="text-[11px] text-[#9CA8A1]">Flat spend this month</div>
            <div className="text-lg font-extrabold tabular-nums text-[#D4F25E] mt-0.5">
              {formatInr(ledger.analytics.thisMonthTotalPaise)}
            </div>
          </div>
        </div>
      </header>

      {/* Crisp Light Workspace Below (Visa daylight clarity) */}
      <main className="px-4 pt-5 space-y-4">
        {/* How to Settle Up (Settlement Engine + Remind + Two-Party Acceptance + Custom Transfer) */}
        <section
          data-tour="settle-up"
          className="bg-white border border-[#E4EAE6] rounded-2xl p-4 shadow-xs"
        >
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-extrabold text-[#111815]">How to Settle Up</h2>
              <p className="text-[11px] text-[#5B6761]">
                Who owes how much to whom
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#F6F8F7] text-[#111815] border border-[#E4EAE6] tabular-nums">
              {ledger.transfers.length} {ledger.transfers.length === 1 ? 'transfer' : 'transfers'}
            </span>
          </div>

          {ledger.transfers.length === 0 ? (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
              <div className="text-xs text-[#065F46]">
                <strong>All square!</strong> Everyone’s running balance is ₹0.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {ledger.transfers.map((t) => {
                const key = `${t.fromMemberId}->${t.toMemberId}`;
                const busy = settlingKey === key;
                const owesMe = Boolean(myMember && t.toMemberId === myMember.id);
                const alreadyReminded = Boolean(remindedKeys[key]);
                const hasPending = pendingSettlements.some(
                  (ps) =>
                    ps.fromMemberId === t.fromMemberId &&
                    ps.toMemberId === t.toMemberId &&
                    ps.amountPaise === t.amountPaise
                );

                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E4EAE6] bg-[#FAFBFB] px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#111815]">
                        <span className="truncate">{t.fromName}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#5B6761] shrink-0" />
                        <span className="truncate">{t.toName}</span>
                      </div>
                      <div className="text-sm font-extrabold text-[#111815] tabular-nums mt-0.5">
                        {formatInr(t.amountPaise)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Remind button ONLY shown for people who owe YOU money */}
                      {owesMe && (
                        <button
                          type="button"
                          onClick={() => setReminderTransfer(t)}
                          className={`min-h-[36px] px-3 rounded-full text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                            alreadyReminded
                              ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669]'
                              : 'bg-white border border-[#D4DDD8] hover:border-[#0F1412] text-[#111815]'
                          }`}
                        >
                          <Bell className="w-3.5 h-3.5" />
                          <span>{alreadyReminded ? 'Reminded' : 'Remind'}</span>
                        </button>
                      )}

                      {hasPending ? (
                        <span className="min-h-[36px] px-3 rounded-full bg-[#FEF3C7] text-[#92400E] text-[11px] font-bold inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>Pending</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMarkPaid(t)}
                          className="min-h-[36px] px-3.5 rounded-full bg-[#0F1412] hover:bg-[#1e2924] text-[#D4F25E] text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                        >
                          {busy ? 'Saving...' : 'Mark Paid'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pending Two-Party Confirmations */}
          {pendingSettlements.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#EFF3F0] space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#92400E] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Waiting for Both Parties to Accept</span>
              </div>
              {pendingSettlements.map((ps) => {
                const fromName = memberById[ps.fromMemberId]?.name || 'Flatmate';
                const toName = memberById[ps.toMemberId]?.name || 'Flatmate';
                const accepted = ps.acceptedByMemberIds || [];
                const isParty = Boolean(
                  myMember && (myMember.id === ps.fromMemberId || myMember.id === ps.toMemberId)
                );
                const iAccepted = Boolean(myMember && accepted.includes(myMember.id));
                const canAccept = isParty && !iAccepted;
                const canCancel = isParty || ps.createdBy === currentUid || flat.createdBy === currentUid;
                const waitingForName = !accepted.includes(ps.fromMemberId)
                  ? fromName
                  : toName;
                const busy = actionSettlementId === ps.id;

                return (
                  <div
                    key={ps.id}
                    className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#111815] flex items-center gap-1">
                        <span className="truncate">{fromName}</span>
                        <ArrowRight className="w-3 h-3 text-[#92400E] shrink-0" />
                        <span className="truncate">{toName}</span>
                        <span className="ml-1 font-extrabold tabular-nums">
                          {formatInr(ps.amountPaise)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#92400E] mt-0.5">
                        {canAccept
                          ? 'Tap Accept to confirm & log this settlement'
                          : `Waiting for ${waitingForName} to accept`}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {canAccept && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAccept(ps.id)}
                          className="min-h-[34px] px-3 rounded-full bg-[#D4F25E] text-[#0F1412] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          {busy ? '...' : 'Accept'}
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDecline(ps.id)}
                          className="min-h-[34px] px-2.5 rounded-full bg-white border border-[#E4EAE6] text-[#5B6761] hover:text-[#E11D48] text-[11px] font-bold cursor-pointer disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Custom Transfer Between Any Two Flatmates */}
          {flat.members.length >= 2 && (
            <div className="mt-3 pt-3 border-t border-[#EFF3F0]">
              <button
                type="button"
                onClick={openCustomTransferForm}
                className="w-full min-h-[40px] rounded-xl border border-[#D4DDD8] bg-[#F6F8F7] hover:bg-[#ECF1EE] text-xs font-bold text-[#111815] flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {showCustomTransfer ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Custom Transfer</span>
                  </>
                ) : (
                  <>
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#0F1412]" />
                    <span>Record Custom Transfer</span>
                  </>
                )}
              </button>

              {showCustomTransfer && (
                <form
                  onSubmit={handleSaveCustomTransfer}
                  className="mt-3 rounded-xl border border-[#D4DDD8] bg-[#F6F8F7] p-3.5 space-y-3"
                >
                  <div className="text-xs font-bold text-[#111815]">
                    Log any transfer amount between flatmates
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                        Paid by
                      </label>
                      <select
                        value={customFromId}
                        onChange={(e) => setCustomFromId(e.target.value)}
                        className="w-full min-h-[40px] rounded-lg bg-white border border-[#D4DDD8] px-2.5 text-xs font-semibold text-[#111815] focus:outline-none focus:border-[#0F1412]"
                      >
                        {flat.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                        Paid to
                      </label>
                      <select
                        value={customToId}
                        onChange={(e) => setCustomToId(e.target.value)}
                        className="w-full min-h-[40px] rounded-lg bg-white border border-[#D4DDD8] px-2.5 text-xs font-semibold text-[#111815] focus:outline-none focus:border-[#0F1412]"
                      >
                        {flat.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                        Amount (₹)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                        placeholder="0"
                        className="w-full min-h-[40px] rounded-lg bg-white border border-[#D4DDD8] px-3 text-sm font-extrabold tabular-nums text-[#111815] focus:outline-none focus:border-[#0F1412]"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                        Note (optional)
                      </label>
                      <input
                        type="text"
                        value={customNote}
                        onChange={(e) => setCustomNote(e.target.value)}
                        placeholder="e.g., Partial UPI"
                        maxLength={200}
                        className="w-full min-h-[40px] rounded-lg bg-white border border-[#D4DDD8] px-3 text-xs text-[#111815] focus:outline-none focus:border-[#0F1412]"
                      />
                    </div>
                  </div>

                  {customErr && (
                    <div role="alert" className="text-[11px] font-semibold text-[#E11D48]">
                      {customErr}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingCustom}
                    className="w-full min-h-[42px] rounded-full bg-[#0F1412] hover:bg-[#1e2924] text-[#D4F25E] text-xs font-extrabold cursor-pointer disabled:opacity-60 transition"
                  >
                    {savingCustom ? 'Recording Transfer...' : 'Record Transfer'}
                  </button>
                </form>
              )}
            </div>
          )}
        </section>

        {/* Top Expenses This Month Card (replaces Flatmate Balances Card) */}
        <section className="bg-white border border-[#E4EAE6] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-extrabold text-[#111815] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#0F1412]" />
                <span>Top Expenses This Month</span>
              </h2>
              <p className="text-[11px] text-[#5B6761]">{currentMonthLabel}</p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#F6F8F7] text-[#111815] border border-[#E4EAE6] tabular-nums">
              Top {topExpensesThisMonth.length}
            </span>
          </div>

          {topExpensesThisMonth.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#C7D3CC] p-5 text-center">
              <p className="text-xs font-bold text-[#111815]">No expenses logged this month yet</p>
              <p className="text-[11px] text-[#5B6761] mt-1">
                Tap <strong>+ Add Bill</strong> to record your first flat expense.
              </p>
              <button
                type="button"
                onClick={onOpenAddBill}
                className="mt-3 min-h-[38px] px-4 rounded-full bg-[#D4F25E] text-[#0F1412] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add First Bill</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {topExpensesThisMonth.map((exp, idx) => {
                const widthPct = Math.max(
                  10,
                  Math.round((exp.totalPaise / maxTopExpensePaise) * 100)
                );
                const payerLabel =
                  exp.payers.length === 1
                    ? memberById[exp.payers[0].memberId]?.name || 'Flatmate'
                    : `${exp.payers.length} payers`;

                return (
                  <div key={exp.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-[#0F1412] text-[#D4F25E] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#111815] truncate">
                            {exp.title}
                          </div>
                          <div className="text-[11px] text-[#5B6761] flex items-center gap-1.5 truncate">
                            <span className="font-semibold text-[#111815]">{exp.category}</span>
                            <span>·</span>
                            <span>Paid by {payerLabel}</span>
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-extrabold tabular-nums text-[#111815] shrink-0">
                        {formatInr(exp.totalPaise)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#EFF3F0] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0F1412]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Compact Flatmates & Invite Footer Card */}
        <section className="rounded-2xl bg-white border border-[#E4EAE6] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold text-[#111815]">
                {flat.members.length} {flat.members.length === 1 ? 'Flatmate' : 'Flatmates'} · Code{' '}
                <span className="tracking-wider">{flat.inviteCode}</span>
              </div>
              <div className="text-[11px] text-[#5B6761] truncate max-w-[210px]">
                {flat.members.map((m) => m.name).join(', ')}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowAddMember((v) => !v)}
                className="min-h-[34px] px-3 rounded-full border border-[#D4DDD8] bg-[#F6F8F7] hover:bg-[#ECF1EE] text-xs font-bold text-[#111815] inline-flex items-center gap-1 cursor-pointer"
              >
                {showAddMember ? <X className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                <span>{showAddMember ? 'Close' : 'Add'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="min-h-[34px] px-3 rounded-full bg-[#0F1412] text-[#D4F25E] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </button>
            </div>
          </div>

          {showAddMember && (
            <form
              onSubmit={handleAddFlatmate}
              className="rounded-xl border border-[#D4DDD8] bg-[#F6F8F7] p-3 space-y-2"
            >
              <div className="text-xs font-bold text-[#111815]">Add a flatmate to {flat.name}</div>
              {memberErr && (
                <div className="text-[11px] text-[#E11D48] font-medium">{memberErr}</div>
              )}
              <div className="grid grid-cols-1 gap-2">
                <input
                  type="text"
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="Flatmate name"
                  className="w-full min-h-[40px] rounded-lg bg-white border border-[#D4DDD8] px-3 text-xs focus:outline-none focus:border-[#0F1412]"
                />
                <input
                  type="email"
                  value={memberEmail}
                  onChange={(e) => setMemberEmail(e.target.value)}
                  placeholder="Email (used for reminders & joining)"
                  className="w-full min-h-[40px] rounded-lg bg-white border border-[#D4DDD8] px-3 text-xs focus:outline-none focus:border-[#0F1412]"
                />
              </div>
              <button
                type="submit"
                disabled={addingMember}
                className="w-full min-h-[38px] rounded-full bg-[#0F1412] text-[#D4F25E] text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {addingMember ? 'Adding...' : 'Add Flatmate'}
              </button>
            </form>
          )}
        </section>
      </main>

      {/* Send Payment Reminder Sheet (Email / Text SMS / WhatsApp / Copy) */}
      {reminderTransfer && (() => {
        const debtor = memberById[reminderTransfer.fromMemberId];
        const msg = buildReminderMessage(reminderTransfer);
        const subject = `PaisaVasool Reminder: ${formatInr(reminderTransfer.amountPaise)} for ${flat.name}`;
        const mailtoHref = `mailto:${encodeURIComponent(debtor?.email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`;
        const smsHref = `sms:?&body=${encodeURIComponent(msg)}`;
        const waHref = `https://wa.me/?text=${encodeURIComponent(msg)}`;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end justify-center"
            onClick={() => setReminderTransfer(null)}
          >
            <div
              className="w-full max-w-md bg-white rounded-t-[28px] p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3.5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-[#111815]">
                    Remind {reminderTransfer.fromName}
                  </h3>
                  <p className="text-xs text-[#5B6761]">
                    Send an email or text for {formatInr(reminderTransfer.amountPaise)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReminderTransfer(null)}
                  aria-label="Close reminder"
                  className="min-w-[36px] min-h-[36px] rounded-full bg-[#F6F8F7] text-[#5B6761] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl bg-[#F6F8F7] border border-[#E4EAE6] p-3 text-xs text-[#111815] leading-relaxed">
                {msg}
              </div>

              <div className="grid grid-cols-1 gap-2">
                <a
                  href={mailtoHref}
                  onClick={() => markReminded(reminderTransfer, 'Email')}
                  className="w-full min-h-[48px] rounded-2xl bg-[#0F1412] text-[#D4F25E] px-4 font-extrabold text-xs flex items-center justify-center gap-2 hover:bg-[#19231E] transition"
                >
                  <Mail className="w-4 h-4" />
                  <span>
                    Send Email{debtor?.email ? ` (${debtor.email})` : ''}
                  </span>
                </a>

                <a
                  href={smsHref}
                  onClick={() => markReminded(reminderTransfer, 'Text')}
                  className="w-full min-h-[48px] rounded-2xl bg-[#D4F25E] text-[#0F1412] px-4 font-extrabold text-xs flex items-center justify-center gap-2 hover:bg-[#c8e84c] transition"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Send Text (SMS)</span>
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => markReminded(reminderTransfer, 'WhatsApp')}
                    className="min-h-[42px] rounded-xl bg-[#F6F8F7] border border-[#E4EAE6] text-[#111815] font-bold text-xs flex items-center justify-center gap-1.5 hover:border-[#0F1412] transition"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#059669]" />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(msg);
                      } catch {
                        // ignore
                      }
                      markReminded(reminderTransfer, 'Clipboard');
                    }}
                    className="min-h-[42px] rounded-xl bg-[#F6F8F7] border border-[#E4EAE6] text-[#111815] font-bold text-xs flex items-center justify-center gap-1.5 hover:border-[#0F1412] transition cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Message</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
