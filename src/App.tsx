import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { ArrowLeft, Camera, Home, Image, Loader2, Mic, PenLine, Plus, Receipt, X } from 'lucide-react';
import { auth, db, getAuthHeader, handleFirestoreError, OperationType } from './firebase';
import type { Expense, ExpenseCategory, FlatGroup, Settlement, SplitEntry, Transfer } from './types';
import { computeLedger, formatInr } from './lib/ledger';
import { AuthGate } from './components/AuthGate';
import { HomeDashboard } from './components/HomeDashboard';
import { ActivityScreen } from './components/ActivityScreen';
import { AskScreen } from './components/AskScreen';
import { ScanExpenseSheet } from './components/ScanExpenseSheet';
import { OnboardingTour } from './components/OnboardingTour';

type Tab = 'home' | 'activity' | 'ask';

function getInitialInviteFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('join') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [flatId, setFlatId] = useState<string>('');
  const [profileLoading, setProfileLoading] = useState(false);

  const [flat, setFlat] = useState<FlatGroup | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addMenuStep, setAddMenuStep] = useState<'main' | 'scan-options'>('main');
  const [billEntryMode, setBillEntryMode] = useState<'manual' | 'scan'>('manual');
  const [scanOpen, setScanOpen] = useState(false);
  const [initialBillFile, setInitialBillFile] = useState<File | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const initialInviteCode = useMemo(() => getInitialInviteFromUrl(), []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  // 1. Auth lifecycle + user profile subscription
  useEffect(() => {
    let unsubProfile: Unsubscribe | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      unsubProfile?.();
      unsubProfile = null;
      setUser(nextUser);
      setDataError(null);

      if (!nextUser) {
        setFlatId('');
        setFlat(null);
        setExpenses([]);
        setSettlements([]);
        setProfileLoading(false);
        setAuthReady(true);
        return;
      }

      setProfileLoading(true);
      try {
        const headers = await getAuthHeader();
        const resp = await fetch('/api/auth/sync', { method: 'POST', headers });
        if (resp.ok) {
          const data = await resp.json();
          if (data?.profile?.flatId) {
            setFlatId(data.profile.flatId);
          }
        }
      } catch (err) {
        console.error('Profile sync failed:', err);
      }

      unsubProfile = onSnapshot(
        doc(db, 'users', nextUser.uid),
        (snap) => {
          const nextFlatId = snap.exists() ? String(snap.data()?.flatId || '') : '';
          setFlatId(nextFlatId);
          setProfileLoading(false);
          setAuthReady(true);
        },
        (err) => {
          setProfileLoading(false);
          setAuthReady(true);
          try {
            handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
          } catch (formatted) {
            setDataError(formatted instanceof Error ? formatted.message : String(formatted));
          }
        }
      );
    });

    return () => {
      unsubAuth();
      unsubProfile?.();
    };
  }, []);

  // 2. Scoped Flat + Expenses + Settlements listeners (only when signed in + flatId resolved)
  useEffect(() => {
    if (!user || !flatId) {
      setFlat(null);
      setExpenses([]);
      setSettlements([]);
      return;
    }

    const unsubFlat = onSnapshot(
      doc(db, 'flats', flatId),
      (snap) => {
        if (!snap.exists()) {
          setFlat(null);
          return;
        }
        const d = snap.data();
        setFlat({
          id: snap.id,
          name: d.name,
          inviteCode: d.inviteCode,
          currency: 'INR',
          createdBy: d.createdBy,
          memberUids: d.memberUids || [],
          members: d.members || [],
          customCategories: Array.isArray(d.customCategories) ? d.customCategories : [],
          createdAt: d.createdAt,
        });
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `flats/${flatId}`);
        } catch (formatted) {
          setDataError(formatted instanceof Error ? formatted.message : String(formatted));
        }
      }
    );

    const expQuery = query(
      collection(db, 'flats', flatId, 'expenses'),
      orderBy('date', 'desc')
    );
    const unsubExp = onSnapshot(
      expQuery,
      (snap) => {
        setExpenses(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Expense, 'id'>),
          }))
        );
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `flats/${flatId}/expenses`);
        } catch (formatted) {
          setDataError(formatted instanceof Error ? formatted.message : String(formatted));
        }
      }
    );

    const setQuery = query(
      collection(db, 'flats', flatId, 'settlements'),
      orderBy('date', 'desc')
    );
    const unsubSet = onSnapshot(
      setQuery,
      (snap) => {
        setSettlements(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Settlement, 'id'>),
          }))
        );
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, `flats/${flatId}/settlements`);
        } catch (formatted) {
          setDataError(formatted instanceof Error ? formatted.message : String(formatted));
        }
      }
    );

    return () => {
      unsubFlat();
      unsubExp();
      unsubSet();
    };
  }, [user, flatId]);

  const ledger = useMemo(
    () => computeLedger(flat?.members || [], expenses, settlements),
    [flat?.members, expenses, settlements]
  );

  const handleSaveExpense = async (payload: {
    title: string;
    category: ExpenseCategory;
    totalPaise: number;
    date: string;
    aiExtracted: boolean;
    payers: SplitEntry[];
    shares: SplitEntry[];
    note: string;
  }) => {
    if (!user || !flat) return;
    const path = `flats/${flat.id}/expenses`;
    try {
      await addDoc(collection(db, 'flats', flat.id, 'expenses'), {
        flatId: flat.id,
        title: payload.title,
        category: payload.category,
        totalPaise: payload.totalPaise,
        date: payload.date,
        aiExtracted: payload.aiExtracted,
        payers: payload.payers,
        shares: payload.shares,
        note: payload.note || '',
        createdBy: user.uid,
        createdAt: new Date().toISOString(),
      });
      showToast(`Saved ${payload.title} (${formatInr(payload.totalPaise)})`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // Auto-open interactive walkthrough on user's first login into the main screen
  useEffect(() => {
    if (!user || !flat) return;
    try {
      const storageKey = `pv_tour_done_${user.uid}`;
      if (!localStorage.getItem(storageKey)) {
        const timer = window.setTimeout(() => setTourOpen(true), 450);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, [user, flat?.id]);

  const handleCloseTour = () => {
    setTourOpen(false);
    if (user) {
      try {
        localStorage.setItem(`pv_tour_done_${user.uid}`, '1');
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleRecordSettlement = async (
    transfer: Transfer,
    customNote?: string,
    isFullMarkPaid = false
  ) => {
    if (!user || !flat) return;
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/settlements/create', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          flatId: flat.id,
          fromMemberId: transfer.fromMemberId,
          toMemberId: transfer.toMemberId,
          amountPaise: transfer.amountPaise,
          note: customNote || '',
          isFullMarkPaid,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not record settlement.');

      if (data.status === 'pending' && data.waitingForName) {
        showToast(`Marked paid — waiting for ${data.waitingForName} to click Accept`);
      } else {
        showToast(
          `Recorded ${formatInr(transfer.amountPaise)} (${transfer.fromName} → ${transfer.toName})`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not record settlement.');
      throw err;
    }
  };

  const handleAcceptSettlement = async (settlementId: string) => {
    if (!flat) return;
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/settlements/accept', {
        method: 'POST',
        headers,
        body: JSON.stringify({ flatId: flat.id, settlementId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not accept settlement.');
      showToast(
        data.status === 'confirmed'
          ? 'Both parties accepted — settlement logged!'
          : 'Accepted — waiting for the other party.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not accept settlement.');
    }
  };

  const handleDeclineSettlement = async (settlementId: string) => {
    if (!flat) return;
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/settlements/decline', {
        method: 'POST',
        headers,
        body: JSON.stringify({ flatId: flat.id, settlementId }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not cancel pending settlement.');
      showToast('Pending settlement cancelled');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel settlement.');
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!flat) return;
    const path = `flats/${flat.id}/expenses/${expenseId}`;
    try {
      await deleteDoc(doc(db, 'flats', flat.id, 'expenses', expenseId));
      showToast('Expense removed from ledger');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleDeleteSettlement = async (settlementId: string) => {
    if (!flat) return;
    const path = `flats/${flat.id}/settlements/${settlementId}`;
    try {
      await deleteDoc(doc(db, 'flats', flat.id, 'settlements', settlementId));
      showToast('Settlement entry removed');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  if (!authReady || profileLoading) {
    return (
      <div className="min-h-dvh bg-[#0F1412] text-[#F4F7F5] flex flex-col items-center justify-center max-w-md mx-auto">
        <Loader2 className="w-7 h-7 text-[#D4F25E] animate-spin" />
        <p className="text-xs text-[#9CA8A1] mt-3 font-medium">Loading PaisaVasool...</p>
      </div>
    );
  }

  if (!user || !flatId) {
    return (
      <AuthGate
        user={user}
        initialInviteCode={initialInviteCode}
        onFlatReady={(newFlatId) => {
          setFlatId(newFlatId);
          if (window.location.search.includes('join=')) {
            window.history.replaceState({}, '', '/');
          }
        }}
      />
    );
  }

  if (!flat) {
    return (
      <div className="min-h-dvh bg-[#F6F8F7] flex flex-col items-center justify-center max-w-md mx-auto px-6 text-center">
        <Loader2 className="w-7 h-7 text-[#0F1412] animate-spin" />
        <p className="text-xs text-[#5B6761] mt-3 font-medium">Syncing your flat ledger...</p>
        {dataError && (
          <div
            role="alert"
            className="mt-4 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] p-3 text-xs text-[#BE123C] text-left break-all"
          >
            {dataError}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F6F8F7] max-w-md mx-auto relative sm:shadow-xl sm:border-x sm:border-[#E4EAE6]">
      {dataError && (
        <div
          role="alert"
          className="mx-4 mt-3 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-3.5 py-2.5 text-xs text-[#BE123C] break-all"
        >
          {dataError}
        </div>
      )}

      {activeTab === 'home' && (
        <HomeDashboard
          flat={flat}
          currentUid={user.uid}
          ledger={ledger}
          expenses={expenses}
          settlements={settlements}
          onRecordSettlement={handleRecordSettlement}
          onAcceptSettlement={handleAcceptSettlement}
          onDeclineSettlement={handleDeclineSettlement}
          onOpenAddBill={() => {
            setAddMenuStep('main');
            setAddMenuOpen(true);
          }}
          onReplayTour={() => {
            setActiveTab('home');
            setTourOpen(true);
          }}
          onToast={showToast}
        />
      )}

      {activeTab === 'activity' && (
        <ActivityScreen
          flat={flat}
          currentUid={user.uid}
          expenses={expenses}
          settlements={settlements}
          onDeleteExpense={handleDeleteExpense}
          onDeleteSettlement={handleDeleteSettlement}
        />
      )}

      {activeTab === 'ask' && <AskScreen flatId={flat.id} flatName={flat.name} />}

      {/* Floating Toast */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 max-w-xs w-max bg-[#0F1412] text-[#D4F25E] text-xs font-bold px-4 py-2.5 rounded-full shadow-lg border border-[#26352E]">
          {toast}
        </div>
      )}

      {/* Quick + Add Bill Chooser Sheet (Scan a Bill -> Camera/Gallery vs Enter Manually) */}
      {addMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
          onClick={() => {
            setAddMenuOpen(false);
            setAddMenuStep('main');
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-[28px] p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            {addMenuStep === 'main' ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-extrabold text-[#111815]">Add a Bill</h2>
                    <p className="text-xs text-[#5B6761]">
                      Choose how you want to record this expense
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAddMenuOpen(false)}
                    aria-label="Close menu"
                    className="min-w-[36px] min-h-[36px] rounded-full bg-[#F6F8F7] text-[#5B6761] hover:text-[#111815] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setAddMenuStep('scan-options')}
                    className="w-full min-h-[64px] rounded-2xl bg-[#0F1412] text-[#F4F7F5] px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer hover:bg-[#19231E] transition"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#D4F25E] text-[#0F1412] flex items-center justify-center shrink-0">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-[#F4F7F5]">Scan a Bill</div>
                      <div className="text-xs text-[#9CA8A1]">
                        Take a photograph or upload from phone gallery
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setAddMenuStep('main');
                      setBillEntryMode('manual');
                      setInitialBillFile(null);
                      setScanOpen(true);
                    }}
                    className="w-full min-h-[64px] rounded-2xl bg-[#F6F8F7] border border-[#E4EAE6] hover:border-[#0F1412] px-4 py-3.5 flex items-center gap-3.5 text-left cursor-pointer transition"
                  >
                    <div className="w-11 h-11 rounded-xl bg-white border border-[#E4EAE6] text-[#0F1412] flex items-center justify-center shrink-0">
                      <PenLine className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-[#111815]">Enter Manually</div>
                      <div className="text-xs text-[#5B6761]">
                        Type merchant, ₹ amount, payers & split
                      </div>
                    </div>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAddMenuStep('main')}
                      aria-label="Back to Add a Bill options"
                      className="min-w-[36px] min-h-[36px] rounded-full bg-[#F6F8F7] text-[#111815] hover:bg-[#ECF1EE] flex items-center justify-center cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div>
                      <h2 className="text-base font-extrabold text-[#111815]">Scan a Bill</h2>
                      <p className="text-xs text-[#5B6761]">
                        Take a photo or choose from your gallery
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setAddMenuStep('main');
                    }}
                    aria-label="Close menu"
                    className="min-w-[36px] min-h-[36px] rounded-full bg-[#F6F8F7] text-[#5B6761] hover:text-[#111815] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 pt-1">
                  <label className="w-full min-h-[64px] rounded-2xl bg-[#0F1412] text-[#F4F7F5] px-4 py-3.5 flex items-center gap-3.5 cursor-pointer hover:bg-[#19231E] transition">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.target.value = '';
                        if (!file) return;
                        setAddMenuOpen(false);
                        setAddMenuStep('main');
                        setBillEntryMode('scan');
                        setInitialBillFile(file);
                        setScanOpen(true);
                      }}
                    />
                    <div className="w-11 h-11 rounded-xl bg-[#D4F25E] text-[#0F1412] flex items-center justify-center shrink-0">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-[#F4F7F5]">
                        Take a Photograph
                      </div>
                      <div className="text-xs text-[#9CA8A1]">
                        Open camera to capture the bill right now
                      </div>
                    </div>
                  </label>

                  <label className="w-full min-h-[64px] rounded-2xl bg-[#F6F8F7] border border-[#E4EAE6] hover:border-[#0F1412] px-4 py-3.5 flex items-center gap-3.5 cursor-pointer transition">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.target.value = '';
                        if (!file) return;
                        setAddMenuOpen(false);
                        setAddMenuStep('main');
                        setBillEntryMode('scan');
                        setInitialBillFile(file);
                        setScanOpen(true);
                      }}
                    />
                    <div className="w-11 h-11 rounded-xl bg-white border border-[#E4EAE6] text-[#0F1412] flex items-center justify-center shrink-0">
                      <Image className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-[#111815]">
                        Upload from Gallery
                      </div>
                      <div className="text-xs text-[#5B6761]">
                        Pick an existing bill photo or screenshot from your phone
                      </div>
                    </div>
                  </label>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation + Prominent Electric-Lime + Add Bill CTA */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-white/95 backdrop-blur-md border-t border-[#E4EAE6] px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]"
      >
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex-1 min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              activeTab === 'home' ? 'text-[#0F1412]' : 'text-[#7D8C84]'
            }`}
          >
            <Home className={`w-5 h-5 ${activeTab === 'home' ? 'stroke-[2.5]' : ''}`} />
            <span>Home</span>
          </button>

          <button
            type="button"
            data-tour="nav-activity"
            onClick={() => setActiveTab('activity')}
            className={`flex-1 min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              activeTab === 'activity' ? 'text-[#0F1412]' : 'text-[#7D8C84]'
            }`}
          >
            <Receipt className={`w-5 h-5 ${activeTab === 'activity' ? 'stroke-[2.5]' : ''}`} />
            <span>Activity</span>
          </button>

          <button
            type="button"
            data-tour="nav-ask"
            onClick={() => setActiveTab('ask')}
            className={`flex-1 min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
              activeTab === 'ask' ? 'text-[#0F1412]' : 'text-[#7D8C84]'
            }`}
          >
            <Mic className={`w-5 h-5 ${activeTab === 'ask' ? 'stroke-[2.5]' : ''}`} />
            <span>Ask</span>
          </button>

          <button
            type="button"
            data-tour="nav-add-bill"
            onClick={() => {
              setAddMenuStep('main');
              setAddMenuOpen(true);
            }}
            className="min-h-[46px] px-4 rounded-full bg-[#D4F25E] hover:bg-[#c8e84c] active:scale-[0.98] text-[#0F1412] font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0 ml-1"
          >
            <Plus className="w-4 h-4 stroke-[2.75]" />
            <span>Add Bill</span>
          </button>
        </div>
      </nav>

      {/* Core Feature: Add & Scan Expense Sheet */}
      <ScanExpenseSheet
        open={scanOpen}
        mode={billEntryMode}
        flat={flat}
        currentUid={user.uid}
        initialFile={initialBillFile}
        onClose={() => {
          setScanOpen(false);
          setInitialBillFile(null);
        }}
        onSaveExpense={handleSaveExpense}
      />

      {/* Interactive First-Time Walkthrough */}
      <OnboardingTour open={tourOpen} onClose={handleCloseTour} />
    </div>
  );
};

export default App;
