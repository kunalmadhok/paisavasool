import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, ExternalLink, Home, KeyRound, Plus, Sparkles, Trash2, Users } from 'lucide-react';
import type { User } from 'firebase/auth';
import { getAuthHeader, getStandaloneUrl, isEmbeddedPreview, signInWithGoogle, signOutUser } from '../firebase';

interface AuthGateProps {
  user: User | null;
  initialInviteCode?: string;
  onFlatReady: (flatId: string) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ user, initialInviteCode = '', onFlatReady }) => {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showBrowserLink, setShowBrowserLink] = useState(isEmbeddedPreview());

  // Flat creation / join state
  const [mode, setMode] = useState<'create' | 'join'>(initialInviteCode ? 'join' : 'create');
  const [flatName, setFlatName] = useState('Flat 302');
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [seedDemo, setSeedDemo] = useState(true);
  const [extraFlatmates, setExtraFlatmates] = useState<Array<{ name: string; email: string }>>([]);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    const res = await signInWithGoogle();
    if (res.needsBrowserWindow) setShowBrowserLink(true);
    if (res.error) setAuthError(res.error);
    setSigningIn(false);
  };

  const addDraftFlatmate = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setExtraFlatmates((prev) => [...prev, { name: trimmed, email: newEmail.trim() }]);
    setNewName('');
    setNewEmail('');
  };

  const handleCreateFlat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flatName.trim()) {
      setSetupError('Please enter your flat name.');
      return;
    }
    setSubmitting(true);
    setSetupError(null);
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/flats/create', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: flatName.trim(),
          flatmates: extraFlatmates,
          seedDemo,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not create flat.');
      onFlatReady(data.flatId);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinFlat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) {
      setSetupError('Enter your flat invite code.');
      return;
    }
    setSubmitting(true);
    setSetupError(null);
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/flats/join', {
        method: 'POST',
        headers,
        body: JSON.stringify({ inviteCode: inviteCode.trim().toUpperCase() }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not join flat.');
      onFlatReady(data.flatId);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-dvh bg-[#F6F8F7] flex flex-col max-w-md mx-auto sm:shadow-xl sm:border-x sm:border-[#E4EAE6]">
        {/* Bold Dark Hero (Splitkaro aesthetic) */}
        <div className="bg-[#0F1412] text-[#F4F7F5] px-6 pt-12 pb-10 rounded-b-[32px]">
          <div className="inline-flex items-center gap-2 bg-[#18221D] border border-[#27362F] px-3 py-1.5 rounded-full text-xs font-semibold text-[#D4F25E] mb-6">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Flatmate Expense & Settlement Ledger</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight leading-tight">
            PaisaVasool
          </h1>
          <p className="text-[#9CA8A1] text-sm mt-2.5 leading-relaxed">
            Snap bills, split fairly across flatmates—even with multiple payers—and always know who settles with whom in fewest transfers.
          </p>

          <div className="grid grid-cols-3 gap-2.5 mt-7">
            <div className="bg-[#18221D] border border-[#24322B] rounded-2xl p-3">
              <div className="text-[#D4F25E] font-bold text-sm">Scan Bills</div>
              <div className="text-[11px] text-[#9CA8A1] mt-0.5">Auto-fill amount & category</div>
            </div>
            <div className="bg-[#18221D] border border-[#24322B] rounded-2xl p-3">
              <div className="text-[#34D399] font-bold text-sm">0-Drift Math</div>
              <div className="text-[11px] text-[#9CA8A1] mt-0.5">Multi-payer & unequal splits</div>
            </div>
            <div className="bg-[#18221D] border border-[#24322B] rounded-2xl p-3">
              <div className="text-[#F4F7F5] font-bold text-sm">Ask Voice</div>
              <div className="text-[11px] text-[#9CA8A1] mt-0.5">Instant ledger answers</div>
            </div>
          </div>
        </div>

        {/* Clean White Sign-In Card (Visa clarity) */}
        <div className="flex-1 px-5 py-7 flex flex-col justify-between">
          <div className="bg-white border border-[#E4EAE6] rounded-2xl p-6 shadow-xs">
            <h2 className="text-lg font-bold text-[#111815]">Sign in to your flat</h2>
            <p className="text-xs text-[#5B6761] mt-1">
              Each flatmate signs in with their own account so your personal balance stays accurate.
            </p>

            {authError && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-3.5 py-2.5 text-xs text-[#BE123C]"
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="mt-5 w-full min-h-[48px] rounded-full bg-[#D4F25E] hover:bg-[#c8e84c] active:scale-[0.99] transition text-[#0F1412] font-bold text-sm flex items-center justify-center gap-2.5 shadow-xs disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#0F1412"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.72 4.34-5.27 4.34-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.78 4.18 14.68 3.25 12.17 3.25 7.2 3.25 3.17 7.28 3.17 12.25s4.03 9 9 9c5.19 0 8.63-3.65 8.63-8.79 0-.59-.06-1.04-.15-1.36z"
                />
              </svg>
              <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            {showBrowserLink && (
              <a
                href={getStandaloneUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 w-full min-h-[44px] rounded-full border border-[#D4DDD8] bg-[#F6F8F7] text-[#111815] font-semibold text-xs flex items-center justify-center gap-1.5 hover:bg-[#ECF1EE] transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in Browser to Sign In</span>
              </a>
            )}
          </div>

          <p className="text-center text-[11px] text-[#5B6761] mt-6">
            One shared flat ledger in ₹ · Built for daily flatmate use
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F6F8F7] flex flex-col max-w-md mx-auto sm:shadow-xl sm:border-x sm:border-[#E4EAE6]">
      <div className="bg-[#0F1412] text-[#F4F7F5] px-6 pt-8 pb-7 rounded-b-[28px]">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold text-[#D4F25E]">Welcome, {user.displayName || user.email}</div>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="text-xs text-[#9CA8A1] hover:text-white underline cursor-pointer"
          >
            Sign out
          </button>
        </div>
        <h1 className="text-2xl font-extrabold mt-2">Set up your flat</h1>
        <p className="text-xs text-[#9CA8A1] mt-1">
          Create a new flat ledger or enter an invite code from your flatmate.
        </p>

        <div className="grid grid-cols-2 gap-2 bg-[#18221D] p-1 rounded-full mt-5 border border-[#24322B]">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setSetupError(null);
            }}
            className={`min-h-[40px] rounded-full text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
              mode === 'create'
                ? 'bg-[#D4F25E] text-[#0F1412]'
                : 'text-[#9CA8A1] hover:text-white'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            Create Flat
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setSetupError(null);
            }}
            className={`min-h-[40px] rounded-full text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
              mode === 'join'
                ? 'bg-[#D4F25E] text-[#0F1412]'
                : 'text-[#9CA8A1] hover:text-white'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Join with Code
          </button>
        </div>
      </div>

      <div className="px-5 py-6 flex-1">
        {setupError && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-3.5 py-2.5 text-xs text-[#BE123C]"
          >
            {setupError}
          </div>
        )}

        {mode === 'create' ? (
          <form onSubmit={handleCreateFlat} className="space-y-4">
            <div className="bg-white border border-[#E4EAE6] rounded-2xl p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#111815] mb-1.5">
                  Flat Name
                </label>
                <input
                  type="text"
                  value={flatName}
                  onChange={(e) => setFlatName(e.target.value)}
                  placeholder="e.g., Flat 302, Indiranagar"
                  maxLength={80}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4DDD8] px-3.5 text-sm text-[#111815] focus:outline-none focus:border-[#0F1412]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[#111815] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#5B6761]" />
                    Add Flatmates Now (optional)
                  </label>
                  <span className="text-[11px] text-[#5B6761]">You can invite later too</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Name"
                    className="flex-1 min-h-[42px] rounded-xl border border-[#D4DDD8] px-3 text-sm focus:outline-none focus:border-[#0F1412]"
                  />
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="Email (optional)"
                    className="flex-1 min-h-[42px] rounded-xl border border-[#D4DDD8] px-3 text-sm focus:outline-none focus:border-[#0F1412]"
                  />
                  <button
                    type="button"
                    onClick={addDraftFlatmate}
                    className="min-w-[42px] min-h-[42px] rounded-xl bg-[#0F1412] text-[#D4F25E] flex items-center justify-center cursor-pointer"
                    aria-label="Add flatmate"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {extraFlatmates.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {extraFlatmates.map((fm, idx) => (
                      <div
                        key={`${fm.name}-${idx}`}
                        className="flex items-center justify-between bg-[#F6F8F7] border border-[#E4EAE6] rounded-xl px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#111815]">{fm.name}</span>
                          {fm.email && <span className="text-[#5B6761] ml-1.5">({fm.email})</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExtraFlatmates((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-[#5B6761] hover:text-[#E11D48] cursor-pointer"
                          aria-label={`Remove ${fm.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seedDemo}
                  onChange={(e) => setSeedDemo(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0F1412] rounded"
                />
                <span className="text-xs text-[#5B6761] leading-snug">
                  <strong className="text-[#111815]">Load sample flat expenses</strong> (Groceries, Electricity, Wi-Fi & Dinner) so you can explore balances right away.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-full bg-[#D4F25E] hover:bg-[#c8e84c] text-[#0F1412] font-bold text-sm flex items-center justify-center gap-2 shadow-xs disabled:opacity-60 cursor-pointer"
            >
              <span>{submitting ? 'Creating flat...' : 'Create Flat Ledger'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoinFlat} className="space-y-4">
            <div className="bg-white border border-[#E4EAE6] rounded-2xl p-5 space-y-3">
              <label className="block text-xs font-bold text-[#111815]">
                Flat Invite Code
              </label>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g., PV7K3M"
                maxLength={12}
                className="w-full min-h-[48px] rounded-xl border border-[#D4DDD8] px-4 text-center text-lg font-extrabold tracking-widest uppercase text-[#111815] focus:outline-none focus:border-[#0F1412]"
              />
              <p className="text-[11px] text-[#5B6761] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                Ask your flatmate for their 6-character code or invite link.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-full bg-[#D4F25E] hover:bg-[#c8e84c] text-[#0F1412] font-bold text-sm flex items-center justify-center gap-2 shadow-xs disabled:opacity-60 cursor-pointer"
            >
              <span>{submitting ? 'Joining flat...' : 'Join Flat Ledger'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
