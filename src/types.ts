export const DEFAULT_EXPENSE_CATEGORIES = [
  'Rent',
  'Utilities',
  'Groceries',
  'Food and Dining',
  'Transport',
  'Petrol',
  'Maid/Cook',
  'Gifts',
  'Udhaar',
  'Health',
  'Entertainment',
] as const;

export type DefaultExpenseCategory = (typeof DEFAULT_EXPENSE_CATEGORIES)[number];
export type ExpenseCategory = string;

export interface SplitEntry {
  memberId: string;
  amountPaise: number;
}

export interface FlatMember {
  id: string;
  name: string;
  email: string;
  uid: string | null;
  avatarColor: string;
}

export interface FlatGroup {
  id: string;
  name: string;
  inviteCode: string;
  currency: 'INR';
  createdBy: string;
  memberUids: string[];
  members: FlatMember[];
  customCategories: string[];
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  flatId: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  flatId: string;
  title: string;
  category: ExpenseCategory;
  totalPaise: number;
  date: string; // YYYY-MM-DD
  aiExtracted: boolean;
  payers: SplitEntry[];
  shares: SplitEntry[];
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface Settlement {
  id: string;
  flatId: string;
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
  date: string; // YYYY-MM-DD
  note?: string;
  status?: 'pending' | 'confirmed';
  acceptedByMemberIds?: string[];
  createdBy: string;
  createdAt: string;
}

export interface MemberBalance {
  memberId: string;
  name: string;
  email: string;
  uid: string | null;
  avatarColor: string;
  totalPaidPaise: number;
  totalOwedPaise: number;
  settlementsPaidPaise: number;
  settlementsReceivedPaise: number;
  netBalancePaise: number;
}

export interface Transfer {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  amountPaise: number;
}

export interface NextPayerRecommendation {
  memberId: string;
  memberName: string;
  currentBalancePaise: number;
  reason: string;
  allSettled: boolean;
}

export interface AnalyticsSnapshot {
  currentMonthKey: string;
  thisMonthTotalPaise: number;
  averageMonthlySpendPaise: number;
  monthCount: number;
  monthlyTotals: Array<{ month: string; totalPaise: number }>;
  categoryTotalsAllTime: Record<string, number>;
  categoryTotalsThisMonth: Record<string, number>;
  highestDebtor: { memberId: string; name: string; owesPaise: number } | null;
  highestCreditor: { memberId: string; name: string; owedPaise: number } | null;
  biggestExpenseThisMonth: { title: string; amountPaise: number; category: string; date: string } | null;
  totalExpenseCount: number;
  totalSettlementCount: number;
}

export interface LedgerSummary {
  balances: MemberBalance[];
  transfers: Transfer[];
  nextPayer: NextPayerRecommendation | null;
  analytics: AnalyticsSnapshot;
  zeroSumCheckPaise: number;
}

export interface BillScanResult {
  title: string;
  totalInr: number | null;
  date: string;
  category: ExpenseCategory;
  confidence: 'high' | 'medium' | 'low';
  aiUsed: boolean;
  message?: string;
}
