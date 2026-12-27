import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';

export interface TourStep {
  target: string;
  title: string;
  description: string;
  note?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    target: 'net-position',
    title: 'Your Net Position',
    description:
      'Total of all amounts you owe or are owed by your roommates across every shared bill and confirmed settlement.',
  },
  {
    target: 'flat-spend',
    title: 'Flat Spend This Month',
    description:
      'Total expenses logged on the flat during the current month so everyone can track monthly spending at a glance.',
  },
  {
    target: 'settle-up',
    title: 'How to Settle Up & Mark Paid',
    description:
      'Shows who owes how much to whom in the fewest transfers. Use Remind to nudge anyone who owes you, or Record Custom Transfer for partial amounts.',
    note: 'Mark Paid: If the full amount is settled between the 2 parties, tap Mark Paid — it logs into the ledger once both parties click Accept.',
  },
  {
    target: 'nav-activity',
    title: 'Activity',
    description:
      'View all logged expenses and transfers. Filter by Paid by, Split with, or quickly see items where you are owed vs. owe money.',
  },
  {
    target: 'nav-ask',
    title: 'Ask',
    description:
      'Conversational AI assistant — tap the mic or type a question to check monthly averages, category totals, or who owes what.',
  },
  {
    target: 'nav-add-bill',
    title: 'Add Bill',
    description:
      'Quick link to add a new transaction — either scan a bill from your camera/gallery or enter details manually.',
  },
];

interface OnboardingTourProps {
  open: boolean;
  onClose: () => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({ open, onClose }) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const step = TOUR_STEPS[stepIndex];

  useEffect(() => {
    if (!open) {
      setStepIndex(0);
      return;
    }

    const measure = () => {
      const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return;
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const updateBox = () => {
        const r = el.getBoundingClientRect();
        setRect(r);
      };
      updateBox();
      const t = window.setTimeout(updateBox, 260);
      return () => window.clearTimeout(t);
    };

    const cleanup = measure();
    const handleResize = () => {
      const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
      if (el) setRect(el.getBoundingClientRect());
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleResize, true);
    return () => {
      cleanup?.();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize, true);
    };
  }, [open, step.target]);

  if (!open) return null;

  const isLast = stepIndex === TOUR_STEPS.length - 1;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 760;
  const placeAbove = rect ? rect.top > viewportHeight * 0.52 : false;

  const padding = 6;
  const highlightStyle: React.CSSProperties | undefined = rect
    ? {
        position: 'fixed',
        top: Math.max(4, rect.top - padding),
        left: Math.max(4, rect.left - padding),
        width: rect.width + padding * 2,
        height: rect.height + padding * 2,
        borderRadius: '18px',
        boxShadow: '0 0 0 9999px rgba(15, 20, 18, 0.72)',
        border: '2.5px solid #D4F25E',
        pointerEvents: 'none',
        zIndex: 60,
        transition: 'all 220ms ease',
      }
    : undefined;

  const cardStyle: React.CSSProperties = rect
    ? placeAbove
      ? {
          position: 'fixed',
          bottom: Math.min(viewportHeight - 160, viewportHeight - rect.top + 18),
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 61,
        }
      : {
          position: 'fixed',
          top: Math.min(viewportHeight - 250, rect.bottom + 18),
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 61,
        }
    : {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 61,
      };

  return (
    <div className="fixed inset-0 z-60" role="dialog" aria-modal="true" aria-label="PaisaVasool walkthrough">
      {/* Fallback full dim overlay if target not measured yet */}
      {!rect && <div className="fixed inset-0 bg-[#0F1412]/75 z-60" />}

      {/* Spotlight Ring */}
      {highlightStyle && <div style={highlightStyle} />}

      {/* Explainer Card */}
      <div
        style={cardStyle}
        className="w-[calc(100%-2rem)] max-w-sm bg-white border border-[#E4EAE6] rounded-2xl p-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#0F1412] bg-[#D4F25E] px-2.5 py-0.5 rounded-full">
            <Sparkles className="w-3 h-3" />
            <span>
              Step {stepIndex + 1} of {TOUR_STEPS.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Skip walkthrough"
            className="text-xs font-bold text-[#5B6761] hover:text-[#111815] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <h3 className="text-base font-extrabold text-[#111815] mt-2.5">{step.title}</h3>
        <p className="text-xs text-[#3F4B45] mt-1 leading-relaxed">{step.description}</p>

        {step.note && (
          <div className="mt-2.5 rounded-xl bg-[#F6F8F7] border border-[#E4EAE6] px-3 py-2 text-[11px] text-[#111815] leading-relaxed">
            {step.note}
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1">
            {TOUR_STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex ? 'w-5 bg-[#0F1412]' : 'w-1.5 bg-[#D4DDD8]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="min-h-[38px] px-3 rounded-full border border-[#D4DDD8] bg-[#F6F8F7] text-[#111815] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onClose();
                } else {
                  setStepIndex((i) => i + 1);
                }
              }}
              className="min-h-[38px] px-4 rounded-full bg-[#0F1412] text-[#D4F25E] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{isLast ? 'Got it!' : 'Next'}</span>
              {!isLast && <ArrowRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
