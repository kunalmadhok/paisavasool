import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, Image as ImageIcon, Loader2, Plus, Sparkles, X } from 'lucide-react';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  type BillScanResult,
  type ExpenseCategory,
  type FlatGroup,
  type SplitEntry,
} from '../types';
import {
  computeEqualShares,
  computeSharesFromPercentages,
  formatInr,
  paiseToInrString,
  paiseToPercentString,
  parseInrToPaise,
  validateExpenseSplits,
} from '../lib/ledger';
import { getAuthHeader } from '../firebase';

interface ScanExpenseSheetProps {
  open: boolean;
  mode?: 'manual' | 'scan';
  flat: FlatGroup;
  currentUid: string;
  initialFile?: File | null;
  onClose: () => void;
  onSaveExpense: (payload: {
    title: string;
    category: ExpenseCategory;
    totalPaise: number;
    date: string;
    aiExtracted: boolean;
    payers: SplitEntry[];
    shares: SplitEntry[];
    note: string;
  }) => Promise<void>;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function prepareBillImages(file: File): Promise<{
  base64: string;
  mimeType: string;
  previewUrl: string;
  ocrDataUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        // Color preview & upload canvas
        const colorCanvas = document.createElement('canvas');
        colorCanvas.width = width;
        colorCanvas.height = height;
        const cCtx = colorCanvas.getContext('2d');
        if (!cCtx) {
          const [, b64] = dataUrl.split(',');
          resolve({
            base64: b64,
            mimeType: file.type || 'image/jpeg',
            previewUrl: dataUrl,
            ocrDataUrl: dataUrl,
          });
          return;
        }
        cCtx.drawImage(img, 0, 0, width, height);
        const compressed = colorCanvas.toDataURL('image/jpeg', 0.85);
        const [, b64] = compressed.split(',');

        // High-contrast grayscale canvas for sharper receipt OCR
        const ocrCanvas = document.createElement('canvas');
        ocrCanvas.width = width;
        ocrCanvas.height = height;
        const oCtx = ocrCanvas.getContext('2d');
        let ocrDataUrl = compressed;
        if (oCtx) {
          oCtx.drawImage(img, 0, 0, width, height);
          const imageData = oCtx.getImageData(0, 0, width, height);
          const data = imageData.data;
          for (let i = 0; i < data.length; i += 4) {
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            const contrasted = Math.max(0, Math.min(255, (lum - 128) * 1.35 + 128));
            data[i] = contrasted;
            data[i + 1] = contrasted;
            data[i + 2] = contrasted;
          }
          oCtx.putImageData(imageData, 0, 0);
          ocrDataUrl = ocrCanvas.toDataURL('image/png');
        }

        resolve({
          base64: b64,
          mimeType: 'image/jpeg',
          previewUrl: compressed,
          ocrDataUrl,
        });
      };
      img.onerror = () => {
        const [, b64] = dataUrl.split(',');
        resolve({
          base64: b64,
          mimeType: file.type || 'image/jpeg',
          previewUrl: dataUrl,
          ocrDataUrl: dataUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

async function runBrowserOcr(
  ocrDataUrl: string,
  onProgress: (pct: number) => void
): Promise<string> {
  try {
    const Tesseract = await import('tesseract.js');
    const result = await Tesseract.recognize(ocrDataUrl, 'eng', {
      logger: (m) => {
        if (m.status === 'recognizing text' && typeof m.progress === 'number') {
          onProgress(Math.round(m.progress * 100));
        }
      },
    });
    return result?.data?.text || '';
  } catch (err) {
    console.warn('Browser OCR fallback:', err);
    return '';
  }
}

export const ScanExpenseSheet: React.FC<ScanExpenseSheetProps> = ({
  open,
  mode = 'manual',
  flat,
  currentUid,
  initialFile = null,
  onClose,
  onSaveExpense,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const myMember = flat.members.find((m) => m.uid === currentUid) || flat.members[0];

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<number | null>(null);
  const [scanBanner, setScanBanner] = useState<string | null>(null);
  const [extractedSummary, setExtractedSummary] = useState<{
    merchant: string;
    amount: number | null;
    category: string;
  } | null>(null);
  const [aiExtracted, setAiExtracted] = useState(false);

  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState(todayIso());
  const [category, setCategory] = useState<ExpenseCategory>('Groceries');
  const [note, setNote] = useState('');

  // Custom category creation state
  const [localAddedCategories, setLocalAddedCategories] = useState<string[]>([]);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Multi-payer state
  const [multiPayer, setMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState(myMember?.id || '');
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});

  // Split shares state
  const [unequalSplit, setUnequalSplit] = useState(false);
  const [unequalMode, setUnequalMode] = useState<'amount' | 'percent'>('amount');
  const [selectedShareIds, setSelectedShareIds] = useState<string[]>(
    flat.members.map((m) => m.id)
  );
  const [customShareAmounts, setCustomShareAmounts] = useState<Record<string, string>>({});
  const [customSharePercents, setCustomSharePercents] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const parsePercentInput = (raw: string): number => {
    const cleaned = raw.replace(/[%\s,]/g, '').trim();
    if (!cleaned) return 0;
    const n = Number(cleaned);
    if (!Number.isFinite(n) || n < 0) return 0;
    return n;
  };

  const buildEqualPercents = (memberIds: string[]): Record<string, string> => {
    const next: Record<string, string> = {};
    if (memberIds.length === 0) return next;
    const base = Math.floor((10000 / memberIds.length)) / 100;
    let running = 0;
    memberIds.forEach((id, idx) => {
      const val =
        idx === memberIds.length - 1
          ? Math.round((100 - running) * 100) / 100
          : base;
      running += val;
      next[id] = Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');
    });
    return next;
  };

  const allCategories = useMemo(() => {
    const merged: string[] = [...DEFAULT_EXPENSE_CATEGORIES];
    const seen = new Set(merged.map((c) => c.toLowerCase()));
    for (const c of [...(flat.customCategories || []), ...localAddedCategories]) {
      const trimmed = c.trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.add(trimmed.toLowerCase());
        merged.push(trimmed);
      }
    }
    return merged;
  }, [flat.customCategories, localAddedCategories]);

  const processBillFile = async (file: File) => {
    setScanning(true);
    setScanProgress(5);
    setFormError(null);
    setScanBanner(null);
    setExtractedSummary(null);

    try {
      const { base64, mimeType, previewUrl: url, ocrDataUrl } = await prepareBillImages(file);
      setPreviewUrl(url);

      const ocrText = await runBrowserOcr(ocrDataUrl, (pct) => {
        setScanProgress(Math.max(10, Math.min(92, pct)));
      });

      setScanProgress(96);
      const headers = await getAuthHeader();
      const resp = await fetch('/api/ai/scan-bill', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          fileName: file.name,
          ocrText,
          customCategories: flat.customCategories || [],
        }),
      });
      const result: BillScanResult = await resp.json();
      if (!resp.ok) {
        throw new Error((result as unknown as { error?: string }).error || 'Could not scan bill.');
      }

      if (result.title) setTitle(result.title);
      if (result.totalInr && result.totalInr > 0) {
        setAmountInput(String(result.totalInr));
      }
      if (result.date) setDate(result.date);
      if (result.category) {
        setCategory(result.category);
      }
      setAiExtracted(Boolean(result.aiUsed));
      if (result.title || result.totalInr) {
        setExtractedSummary({
          merchant: result.title || 'Not detected',
          amount: result.totalInr,
          category: result.category,
        });
      }
      setScanBanner(
        result.message ||
          (result.aiUsed
            ? 'Extracted merchant, total & category from your bill. Edit anything below if needed.'
            : 'Bill photo attached. Confirm the merchant, total & category below.')
      );
    } catch (err) {
      setScanBanner(
        err instanceof Error
          ? err.message
          : 'Could not read bill automatically—enter details manually below.'
      );
    } finally {
      setScanning(false);
      setScanProgress(null);
    }
  };

  useEffect(() => {
    if (open) {
      const active = flat.members.find((m) => m.uid === currentUid) || flat.members[0];
      setSinglePayerId(active?.id || '');
      setSelectedShareIds(flat.members.map((m) => m.id));
      setPayerAmounts({});
      setCustomShareAmounts({});
      setCustomSharePercents({});
      setMultiPayer(false);
      setUnequalSplit(false);
      setUnequalMode('amount');
      setPreviewUrl(null);
      setScanBanner(null);
      setExtractedSummary(null);
      setScanProgress(null);
      setAiExtracted(false);
      setTitle('');
      setAmountInput('');
      setDate(todayIso());
      setCategory('Groceries');
      setNote('');
      setShowNewCategory(false);
      setNewCategoryInput('');
      setCategoryError(null);
      setFormError(null);
      if (initialFile) {
        void processBillFile(initialFile);
      }
    }
  }, [open, flat.members, currentUid, initialFile]);

  const totalPaise = useMemo(() => parseInrToPaise(amountInput), [amountInput]);

  const computedPayers: SplitEntry[] = useMemo(() => {
    if (!multiPayer) {
      return singlePayerId ? [{ memberId: singlePayerId, amountPaise: totalPaise }] : [];
    }
    return flat.members
      .map((m) => ({
        memberId: m.id,
        amountPaise: parseInrToPaise(payerAmounts[m.id] || ''),
      }))
      .filter((p) => p.amountPaise > 0);
  }, [multiPayer, singlePayerId, totalPaise, flat.members, payerAmounts]);

  const computedShares: SplitEntry[] = useMemo(() => {
    if (!unequalSplit) {
      return computeEqualShares(totalPaise, selectedShareIds);
    }
    if (unequalMode === 'percent') {
      return computeSharesFromPercentages(
        totalPaise,
        flat.members.map((m) => ({
          memberId: m.id,
          percent: parsePercentInput(customSharePercents[m.id] || ''),
        }))
      );
    }
    return flat.members
      .map((m) => ({
        memberId: m.id,
        amountPaise: parseInrToPaise(customShareAmounts[m.id] || ''),
      }))
      .filter((s) => s.amountPaise > 0);
  }, [
    unequalSplit,
    unequalMode,
    totalPaise,
    selectedShareIds,
    flat.members,
    customShareAmounts,
    customSharePercents,
  ]);

  const payerSumPaise = computedPayers.reduce((acc, p) => acc + p.amountPaise, 0);
  const shareSumPaise = computedShares.reduce((acc, s) => acc + s.amountPaise, 0);
  const percentSum = useMemo(() => {
    if (unequalMode === 'percent') {
      const raw = flat.members.reduce(
        (acc, m) => acc + parsePercentInput(customSharePercents[m.id] || ''),
        0
      );
      return Math.round(raw * 100) / 100;
    }
    if (totalPaise <= 0) return 0;
    return Math.round((shareSumPaise / totalPaise) * 10000) / 100;
  }, [unequalMode, flat.members, customSharePercents, totalPaise, shareSumPaise]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processBillFile(file);
  };

  const handleCreateCategory = async () => {
    const trimmed = newCategoryInput.trim().slice(0, 40);
    if (!trimmed) {
      setCategoryError('Enter a category name.');
      return;
    }
    const existing = allCategories.find((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setCategory(existing);
      setShowNewCategory(false);
      setNewCategoryInput('');
      setCategoryError(null);
      return;
    }

    setCreatingCategory(true);
    setCategoryError(null);
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/flats/categories', {
        method: 'POST',
        headers,
        body: JSON.stringify({ flatId: flat.id, name: trimmed }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not save category.');
      const savedName = String(data.category || trimmed);
      setLocalAddedCategories((prev) =>
        prev.some((c) => c.toLowerCase() === savedName.toLowerCase()) ? prev : [...prev, savedName]
      );
      setCategory(savedName);
      setShowNewCategory(false);
      setNewCategoryInput('');
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : 'Could not add category.');
    } finally {
      setCreatingCategory(false);
    }
  };

  const toggleMultiPayer = () => {
    if (!multiPayer && singlePayerId && totalPaise > 0) {
      setPayerAmounts({ [singlePayerId]: paiseToInrString(totalPaise) });
    }
    setMultiPayer((v) => !v);
  };

  const toggleUnequalSplit = () => {
    if (!unequalSplit) {
      const ids = selectedShareIds.length > 0 ? selectedShareIds : flat.members.map((m) => m.id);
      if (totalPaise > 0) {
        const eq = computeEqualShares(totalPaise, ids);
        const nextAmt: Record<string, string> = {};
        for (const s of eq) nextAmt[s.memberId] = paiseToInrString(s.amountPaise);
        setCustomShareAmounts(nextAmt);
      }
      setCustomSharePercents(buildEqualPercents(ids));
      setUnequalMode('amount');
    }
    setUnequalSplit((v) => !v);
  };

  const switchUnequalMode = (nextMode: 'amount' | 'percent') => {
    if (nextMode === unequalMode) return;
    if (nextMode === 'percent') {
      if (totalPaise > 0 && shareSumPaise > 0) {
        const nextPct: Record<string, string> = {};
        for (const m of flat.members) {
          const amt = parseInrToPaise(customShareAmounts[m.id] || '');
          nextPct[m.id] = paiseToPercentString(amt, totalPaise);
        }
        setCustomSharePercents(nextPct);
      } else if (Object.keys(customSharePercents).length === 0) {
        setCustomSharePercents(buildEqualPercents(flat.members.map((m) => m.id)));
      }
    } else {
      const nextAmt: Record<string, string> = {};
      for (const s of computedShares) {
        nextAmt[s.memberId] = paiseToInrString(s.amountPaise);
      }
      setCustomShareAmounts(nextAmt);
    }
    setUnequalMode(nextMode);
  };

  const handleAmountShareChange = (memberId: string, value: string) => {
    const baseAmounts: Record<string, string> =
      unequalMode === 'percent'
        ? Object.fromEntries(
            computedShares.map((s) => [s.memberId, paiseToInrString(s.amountPaise)])
          )
        : { ...customShareAmounts };
    baseAmounts[memberId] = value;
    setUnequalMode('amount');
    setCustomShareAmounts(baseAmounts);
    if (totalPaise > 0) {
      const nextPct: Record<string, string> = {};
      for (const m of flat.members) {
        const amt = parseInrToPaise(baseAmounts[m.id] || '');
        nextPct[m.id] = paiseToPercentString(amt, totalPaise);
      }
      setCustomSharePercents(nextPct);
    }
  };

  const handlePercentShareChange = (memberId: string, value: string) => {
    const basePercents: Record<string, string> =
      unequalMode === 'amount' && totalPaise > 0
        ? Object.fromEntries(
            flat.members.map((m) => [
              m.id,
              paiseToPercentString(parseInrToPaise(customShareAmounts[m.id] || ''), totalPaise),
            ])
          )
        : { ...customSharePercents };
    basePercents[memberId] = value;
    setUnequalMode('percent');
    setCustomSharePercents(basePercents);
  };

  const toggleMemberInEqualSplit = (memberId: string) => {
    setSelectedShareIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter a merchant or bill name.');
      return;
    }

    if (unequalSplit && unequalMode === 'percent' && Math.abs(percentSum - 100) > 0.01) {
      setFormError(
        `Split percentages must add up to 100% (currently ${percentSum.toFixed(2).replace(/\.?0+$/, '')}%).`
      );
      return;
    }

    const check = validateExpenseSplits(totalPaise, computedPayers, computedShares);
    if (!check.valid) {
      setFormError(check.error || 'Please verify amounts.');
      return;
    }

    setSaving(true);
    try {
      await onSaveExpense({
        title: trimmedTitle.slice(0, 120),
        category: category.trim().slice(0, 40) || 'Groceries',
        totalPaise,
        date: date || todayIso(),
        aiExtracted,
        payers: computedPayers,
        shares: computedShares,
        note: note.trim().slice(0, 240),
      });
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center">
      <div className="w-full max-w-md max-h-[94dvh] bg-[#F6F8F7] rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden shadow-2xl">
        {/* Sheet Header (Dark) */}
        <div className="bg-[#0F1412] text-[#F4F7F5] px-5 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-extrabold">
              {mode === 'scan' ? 'Scan Bill' : 'Add Bill'}
            </h2>
            <p className="text-[11px] text-[#9CA8A1]">
              {mode === 'scan'
                ? 'Review extracted merchant, total & category'
                : 'Enter merchant, total ₹, category & split'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[36px] min-h-[36px] rounded-full bg-[#18221D] text-[#9CA8A1] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Bill Photo Section — ONLY shown in Scan Bill mode, omitted in Enter Manually */}
          {mode === 'scan' && (
            <div className="bg-white border border-[#E4EAE6] rounded-2xl p-3.5 space-y-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="flex items-center gap-3">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Scanned bill preview"
                    className="w-14 h-14 rounded-xl object-cover border border-[#E4EAE6] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#0F1412] text-[#D4F25E] flex items-center justify-center shrink-0">
                    {scanning ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Camera className="w-5 h-5" />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#111815]">
                    {scanning
                      ? `Reading bill${scanProgress !== null ? ` (${scanProgress}%)` : '...'}`
                      : 'Bill Photo Attached'}
                  </div>
                  <p className="text-[11px] text-[#5B6761] mt-0.5">
                    {scanning
                      ? 'Extracting merchant name, total ₹ & expense category'
                      : 'Retake or pick another photo if needed'}
                  </p>
                </div>

                {scanning && <Loader2 className="w-4 h-4 text-[#0F1412] animate-spin shrink-0" />}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[38px] rounded-xl bg-[#0F1412] text-[#D4F25E] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Take Photo</span>
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[38px] rounded-xl bg-[#F6F8F7] border border-[#D4DDD8] text-[#111815] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>From Gallery</span>
                </button>
              </div>

              {extractedSummary && (
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="rounded-lg bg-[#F6F8F7] border border-[#E4EAE6] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold uppercase text-[#5B6761]">Merchant</div>
                    <div className="text-xs font-extrabold text-[#111815] truncate">
                      {extractedSummary.merchant}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F6F8F7] border border-[#E4EAE6] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold uppercase text-[#5B6761]">Total</div>
                    <div className="text-xs font-extrabold text-[#111815] tabular-nums truncate">
                      {extractedSummary.amount !== null
                        ? formatInr(Math.round(extractedSummary.amount * 100))
                        : 'Enter below'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#F6F8F7] border border-[#E4EAE6] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold uppercase text-[#5B6761]">Category</div>
                    <div className="text-xs font-extrabold text-[#059669] truncate">
                      {extractedSummary.category}
                    </div>
                  </div>
                </div>
              )}

              {scanBanner && (
                <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-2 text-xs text-[#065F46] flex items-start gap-2">
                  {aiExtracted ? (
                    <Sparkles className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                  )}
                  <span>{scanBanner}</span>
                </div>
              )}
            </div>
          )}

          {/* Core Bill Details */}
          <div className="bg-white border border-[#E4EAE6] rounded-2xl p-4 space-y-3.5">
            <div className="grid grid-cols-5 gap-2.5">
              <div className="col-span-3">
                <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                  Merchant Name
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Zepto, Swiggy, IndianOil"
                  maxLength={120}
                  className="w-full min-h-[44px] rounded-xl border border-[#D4DDD8] px-3 text-sm font-medium text-[#111815] focus:outline-none focus:border-[#0F1412]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                  Total Amount (₹)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[44px] rounded-xl border border-[#D4DDD8] px-3 text-base font-extrabold tabular-nums text-[#111815] focus:outline-none focus:border-[#0F1412]"
                />
              </div>
            </div>

            {/* Category Section — 11 Default Categories + Custom Category Creator */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-[#5B6761]">Category</label>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewCategory((v) => !v);
                    setCategoryError(null);
                  }}
                  className="text-[11px] font-bold text-[#0F1412] inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  {showNewCategory ? (
                    <>
                      <X className="w-3 h-3" />
                      <span>Cancel</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>New Category</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {allCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[34px] px-3 rounded-full text-xs font-bold transition cursor-pointer ${
                      category === cat
                        ? 'bg-[#0F1412] text-[#D4F25E]'
                        : 'bg-[#F6F8F7] text-[#5B6761] border border-[#E4EAE6] hover:border-[#0F1412]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}

                {!showNewCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewCategory(true);
                      setCategoryError(null);
                    }}
                    className="min-h-[34px] px-3 rounded-full text-xs font-bold border border-dashed border-[#0F1412]/50 text-[#0F1412] bg-[#FAFBFB] hover:bg-[#ECF1EE] inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add New</span>
                  </button>
                )}
              </div>

              {showNewCategory && (
                <div className="mt-2.5 rounded-xl border border-[#D4DDD8] bg-[#F6F8F7] p-2.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newCategoryInput}
                      onChange={(e) => setNewCategoryInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateCategory();
                        }
                      }}
                      placeholder="New category name (e.g., Laundry, Pets)"
                      maxLength={40}
                      className="flex-1 min-h-[38px] rounded-lg bg-white border border-[#D4DDD8] px-3 text-xs font-medium text-[#111815] focus:outline-none focus:border-[#0F1412]"
                    />
                    <button
                      type="button"
                      disabled={creatingCategory}
                      onClick={() => void handleCreateCategory()}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#0F1412] text-[#D4F25E] text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      {creatingCategory ? 'Adding...' : 'Add'}
                    </button>
                  </div>
                  {categoryError && (
                    <div className="text-[11px] font-semibold text-[#E11D48]">{categoryError}</div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#D4DDD8] px-3 text-xs font-semibold text-[#111815] focus:outline-none focus:border-[#0F1412]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#5B6761] mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., milk + bread"
                  maxLength={240}
                  className="w-full min-h-[42px] rounded-xl border border-[#D4DDD8] px-3 text-xs text-[#111815] focus:outline-none focus:border-[#0F1412]"
                />
              </div>
            </div>
          </div>

          {/* Paid By — Single or Multiple Payers */}
          <div className="bg-white border border-[#E4EAE6] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-[#111815]">Paid By</div>
              <button
                type="button"
                onClick={toggleMultiPayer}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-bold transition cursor-pointer ${
                  multiPayer
                    ? 'bg-[#0F1412] text-[#D4F25E]'
                    : 'bg-[#F6F8F7] text-[#5B6761] border border-[#E4EAE6]'
                }`}
              >
                {multiPayer ? 'Multiple payers ON' : 'Multiple payers?'}
              </button>
            </div>

            {!multiPayer ? (
              <div className="flex flex-wrap gap-1.5">
                {flat.members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSinglePayerId(m.id)}
                    className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold transition cursor-pointer ${
                      singlePayerId === m.id
                        ? 'bg-[#0F1412] text-[#D4F25E]'
                        : 'bg-[#F6F8F7] text-[#111815] border border-[#E4EAE6]'
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {flat.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#111815] truncate">{m.name}</span>
                    <div className="relative w-32">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#5B6761] font-bold">
                        ₹
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={payerAmounts[m.id] || ''}
                        onChange={(e) =>
                          setPayerAmounts((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        placeholder="0"
                        className="w-full min-h-[38px] rounded-lg border border-[#D4DDD8] pl-7 pr-2.5 text-right text-xs font-bold tabular-nums focus:outline-none focus:border-[#0F1412]"
                      />
                    </div>
                  </div>
                ))}
                <div
                  className={`text-[11px] font-bold tabular-nums text-right pt-1 ${
                    totalPaise > 0 && payerSumPaise === totalPaise
                      ? 'text-[#059669]'
                      : 'text-[#E11D48]'
                  }`}
                >
                  {totalPaise > 0 && payerSumPaise === totalPaise
                    ? `Matched ${formatInr(totalPaise)}`
                    : `Remaining to assign: ${formatInr(totalPaise - payerSumPaise)}`}
                </div>
              </div>
            )}
          </div>

          {/* Split For — Equal or Unequal Shares */}
          <div className="bg-white border border-[#E4EAE6] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-[#111815]">Split Between</div>
              <button
                type="button"
                onClick={toggleUnequalSplit}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-bold transition cursor-pointer ${
                  unequalSplit
                    ? 'bg-[#0F1412] text-[#D4F25E]'
                    : 'bg-[#F6F8F7] text-[#5B6761] border border-[#E4EAE6]'
                }`}
              >
                {unequalSplit ? 'Unequal split ON' : 'Unequal split?'}
              </button>
            </div>

            {!unequalSplit ? (
              <div className="space-y-1.5">
                {flat.members.map((m) => {
                  const checked = selectedShareIds.includes(m.id);
                  const shareObj = computedShares.find((s) => s.memberId === m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex items-center justify-between rounded-xl px-3 py-2.5 border transition cursor-pointer ${
                        checked
                          ? 'bg-[#FAFBFB] border-[#0F1412]/25'
                          : 'bg-white border-[#EFF3F0] opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMemberInEqualSplit(m.id)}
                          className="h-4 w-4 accent-[#0F1412]"
                        />
                        <span className="text-xs font-bold text-[#111815]">{m.name}</span>
                      </div>
                      <span className="text-xs font-extrabold tabular-nums text-[#111815]">
                        {checked && shareObj ? formatInr(shareObj.amountPaise) : '₹0'}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Unequal Split Mode Switcher: By Amount (₹) vs By Percentage (%) */}
                <div className="grid grid-cols-2 gap-1.5 bg-[#F6F8F7] p-1 rounded-xl border border-[#E4EAE6]">
                  <button
                    type="button"
                    onClick={() => switchUnequalMode('amount')}
                    className={`min-h-[34px] rounded-lg text-xs font-bold transition cursor-pointer ${
                      unequalMode === 'amount'
                        ? 'bg-[#0F1412] text-[#D4F25E] shadow-xs'
                        : 'text-[#5B6761] hover:text-[#111815]'
                    }`}
                  >
                    By Amount (₹)
                  </button>
                  <button
                    type="button"
                    onClick={() => switchUnequalMode('percent')}
                    className={`min-h-[34px] rounded-lg text-xs font-bold transition cursor-pointer ${
                      unequalMode === 'percent'
                        ? 'bg-[#0F1412] text-[#D4F25E] shadow-xs'
                        : 'text-[#5B6761] hover:text-[#111815]'
                    }`}
                  >
                    By Percentage (%)
                  </button>
                </div>

                {/* Column Header */}
                <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] font-bold uppercase tracking-wide text-[#5B6761]">
                  <span>Flatmate</span>
                  <div className="flex items-center gap-2">
                    <span className="w-24 text-right">Amount (₹)</span>
                    <span className="w-20 text-right">Share (%)</span>
                  </div>
                </div>

                {flat.members.map((m) => {
                  const computedEntry = computedShares.find((s) => s.memberId === m.id);
                  const displayAmount =
                    unequalMode === 'amount'
                      ? customShareAmounts[m.id] || ''
                      : computedEntry
                        ? paiseToInrString(computedEntry.amountPaise)
                        : '';
                  const displayPercent =
                    unequalMode === 'percent'
                      ? customSharePercents[m.id] || ''
                      : paiseToPercentString(
                          parseInrToPaise(customShareAmounts[m.id] || ''),
                          totalPaise
                        );

                  return (
                    <div key={m.id} className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111815] truncate min-w-0 flex-1">
                        {m.name}
                      </span>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="relative w-24">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#5B6761] font-bold">
                            ₹
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${m.name} amount in rupees`}
                            value={displayAmount}
                            onChange={(e) => handleAmountShareChange(m.id, e.target.value)}
                            placeholder="0"
                            className={`w-full min-h-[38px] rounded-lg border pl-6 pr-2 text-right text-xs font-bold tabular-nums focus:outline-none focus:border-[#0F1412] ${
                              unequalMode === 'amount'
                                ? 'border-[#0F1412]/50 bg-white text-[#111815]'
                                : 'border-[#E4EAE6] bg-[#FAFBFB] text-[#5B6761]'
                            }`}
                          />
                        </div>

                        <div className="relative w-20">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${m.name} percentage share`}
                            value={displayPercent}
                            onChange={(e) => handlePercentShareChange(m.id, e.target.value)}
                            placeholder="0"
                            className={`w-full min-h-[38px] rounded-lg border pl-2 pr-6 text-right text-xs font-bold tabular-nums focus:outline-none focus:border-[#0F1412] ${
                              unequalMode === 'percent'
                                ? 'border-[#0F1412]/50 bg-white text-[#111815]'
                                : 'border-[#E4EAE6] bg-[#FAFBFB] text-[#5B6761]'
                            }`}
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#5B6761] font-bold">
                            %
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Live Validation Footer */}
                {unequalMode === 'percent' ? (
                  <div
                    className={`text-[11px] font-bold tabular-nums text-right pt-1 ${
                      Math.abs(percentSum - 100) <= 0.01 && totalPaise > 0
                        ? 'text-[#059669]'
                        : 'text-[#E11D48]'
                    }`}
                  >
                    {Math.abs(percentSum - 100) <= 0.01
                      ? totalPaise > 0
                        ? `100% allocated · Matched ${formatInr(totalPaise)}`
                        : '100% allocated · Enter bill total above'
                      : `Total: ${percentSum.toFixed(2).replace(/\.?0+$/, '')}% (${(100 - percentSum).toFixed(2).replace(/\.?0+$/, '')}% remaining)`}
                  </div>
                ) : (
                  <div
                    className={`text-[11px] font-bold tabular-nums text-right pt-1 ${
                      totalPaise > 0 && shareSumPaise === totalPaise
                        ? 'text-[#059669]'
                        : 'text-[#E11D48]'
                    }`}
                  >
                    {totalPaise > 0 && shareSumPaise === totalPaise
                      ? `Matched ${formatInr(totalPaise)} (100%)`
                      : `Remaining to split: ${formatInr(totalPaise - shareSumPaise)} (${percentSum.toFixed(2).replace(/\.?0+$/, '')}%)`}
                  </div>
                )}
              </div>
            )}
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-[#FFF1F2] border border-[#FECDD3] px-3.5 py-2.5 text-xs font-medium text-[#BE123C]"
            >
              {formError}
            </div>
          )}

          {/* Save CTA */}
          <div className="pt-1 pb-2">
            <button
              type="submit"
              disabled={saving || scanning}
              className="w-full min-h-[50px] rounded-full bg-[#D4F25E] hover:bg-[#c8e84c] active:scale-[0.99] text-[#0F1412] font-extrabold text-sm shadow-sm disabled:opacity-60 transition cursor-pointer"
            >
              {saving
                ? 'Saving to Ledger...'
                : totalPaise > 0
                  ? `Save Expense · ${formatInr(totalPaise)}`
                  : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
