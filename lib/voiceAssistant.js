import { DEFAULT_CATEGORIES } from './receiptParser.js';

function formatInr(paise, signed = false) {
  const absPaise = Math.abs(Math.round(paise));
  const hasPaise = absPaise % 100 !== 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(absPaise / 100);
  if (signed) {
    if (paise > 0) return `+₹${formatted}`;
    if (paise < 0) return `-₹${formatted}`;
    return '₹0';
  }
  return paise < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWord(text, phrase) {
  const p = String(phrase || '').trim();
  if (!p) return false;
  return new RegExp(`\\b${escapeRegExp(p)}\\b`, 'i').test(text);
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function normalizeVoiceQuery(raw) {
  let q = String(raw || '').toLowerCase().trim();
  // Remove polite wake/filler phrases
  q = q.replace(/^(hey|hi|hello|ok|okay)\s+(paisa\s*vasool|paisavasool|assistant)[,!\s]*/i, '');
  q = q.replace(/^(can you tell me|could you tell me|please tell me|tell me)\s+/i, '');
  // Common Indian-English Web Speech API transcription fixes
  q = q.replace(/\bwho\s+owns\s+(me|us|the\s+most|money|whom)\b/g, 'who owes $1');
  q = q.replace(/\bhow\s+much\s+do\s+i\s+own\b/g, 'how much do i owe');
  q = q.replace(/\bdo\s+i\s+own\b/g, 'do i owe');
  q = q.replace(/\bo's\b/g, 'owes');
  q = q.replace(/\bwi\s+fi\b/g, 'wi-fi');
  q = q.replace(/\bflat\s+mates?\b/g, 'flatmates');
  q = q.replace(/\budhar\b/g, 'udhaar');
  q = q.replace(/[?!.,]+$/g, '').replace(/\s{2,}/g, ' ').trim();
  return q;
}

const CATEGORY_SYNONYMS = {
  Rent: ['rent', 'house rent', 'flat rent', 'lease', 'landlord', 'maintenance'],
  Utilities: [
    'utility', 'utilities', 'electricity', 'electric', 'power', 'bescom',
    'wifi', 'wi-fi', 'internet', 'broadband', 'airtel', 'jiofiber', 'jio fiber',
    'water bill', 'gas bill', 'gas', 'lpg', 'dth',
  ],
  Groceries: [
    'grocery', 'groceries', 'bigbasket', 'blinkit', 'zepto', 'instamart',
    'dmart', 'supermarket', 'vegetables', 'veggies', 'milk', 'fruits', 'kirana',
  ],
  'Food and Dining': [
    'food and dining', 'food & dining', 'food', 'dining', 'swiggy', 'zomato',
    'dinner', 'lunch', 'breakfast', 'restaurant', 'cafe', 'coffee', 'snacks', 'eating out',
  ],
  Transport: [
    'transport', 'transportation', 'commute', 'uber', 'ola', 'rapido',
    'cab', 'cabs', 'taxi', 'auto', 'metro', 'flight', 'train', 'bus', 'toll', 'parking',
  ],
  Petrol: ['petrol', 'diesel', 'fuel', 'cng', 'indianoil', 'bpcl', 'hpcl', 'shell', 'gas station'],
  'Maid/Cook': ['maid', 'cook', 'maid/cook', 'househelp', 'house help', 'domestic help', 'cleaner', 'cleaning', 'laundry'],
  Gifts: ['gift', 'gifts', 'bouquet', 'flowers', 'birthday', 'present', 'hamper'],
  Udhaar: ['udhaar', 'loan', 'borrowed', 'borrow', 'lent', 'advance'],
  Health: ['health', 'medical', 'medicine', 'medicines', 'pharmacy', 'chemist', 'doctor', 'hospital', 'clinic', 'apollo', 'gym'],
  Entertainment: ['entertainment', 'movie', 'movies', 'cinema', 'pvr', 'inox', 'bookmyshow', 'netflix', 'spotify', 'concert', 'outing', 'party'],
};

const MONTH_NAMES = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function extractTimeframe(q, nowDate) {
  const today = isoDate(nowDate);
  const currentMonthKey = today.slice(0, 7);

  if (hasWord(q, 'today')) {
    return { label: 'today', filter: (d) => d === today };
  }
  if (hasWord(q, 'yesterday')) {
    const y = new Date(nowDate);
    y.setDate(y.getDate() - 1);
    const yStr = isoDate(y);
    return { label: 'yesterday', filter: (d) => d === yStr };
  }
  if (hasWord(q, 'this week') || hasWord(q, 'past week') || hasWord(q, 'last 7 days')) {
    const weekAgo = new Date(nowDate);
    weekAgo.setDate(weekAgo.getDate() - 6);
    const minStr = isoDate(weekAgo);
    return { label: 'this week', filter: (d) => d >= minStr && d <= today };
  }
  if (hasWord(q, 'last month') || hasWord(q, 'previous month')) {
    const lm = new Date(nowDate.getFullYear(), nowDate.getMonth() - 1, 1);
    const lmKey = `${lm.getFullYear()}-${String(lm.getMonth() + 1).padStart(2, '0')}`;
    const label = lm.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    return { label, monthKey: lmKey, filter: (d) => String(d || '').slice(0, 7) === lmKey };
  }
  if (hasWord(q, 'this month') || hasWord(q, 'current month')) {
    return {
      label: 'this month',
      monthKey: currentMonthKey,
      filter: (d) => String(d || '').slice(0, 7) === currentMonthKey,
    };
  }

  // Specific month name (e.g., "in November", "for October")
  for (const [name, monthIdx] of Object.entries(MONTH_NAMES)) {
    if (hasWord(q, name)) {
      const year = monthIdx > nowDate.getMonth() ? nowDate.getFullYear() - 1 : nowDate.getFullYear();
      const mk = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
      const label = new Date(year, monthIdx, 1).toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      });
      return { label, monthKey: mk, filter: (d) => String(d || '').slice(0, 7) === mk };
    }
  }

  return null;
}

function extractMentionedMembers(q, members, callerBalance) {
  const tokens = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const matched = [];
  const seen = new Set();

  for (const m of members) {
    const full = String(m.name || '').toLowerCase().trim();
    const first = full.split(/\s+/)[0] || '';
    if (!first) continue;

    let hit = false;
    if (hasWord(q, full) || (first.length >= 2 && hasWord(q, first))) {
      hit = true;
    } else if (first.length >= 4) {
      // Fuzzy 1-typo tolerance for Indian names misheard by Web Speech API (e.g., "Sima" -> "Seema")
      for (const tok of tokens) {
        if (tok.length >= 4 && editDistance(tok, first) === 1) {
          hit = true;
          break;
        }
      }
    }

    if (hit && !seen.has(m.id)) {
      seen.add(m.id);
      matched.push(m);
    }
  }

  const mentionsSelf =
    /\b(i|me|my|mine|myself)\b/i.test(q) && Boolean(callerBalance);

  return { members: matched, mentionsSelf };
}

function extractMentionedCategory(q, customCategories = [], recordedCategories = []) {
  // 1. Check custom & recorded categories first (exact word match)
  const extraCats = [...new Set([...customCategories, ...recordedCategories])].filter(
    (c) => c && !DEFAULT_CATEGORIES.includes(c)
  );
  for (const cat of extraCats) {
    if (hasWord(q, cat.toLowerCase())) {
      return cat;
    }
  }

  // 2. Check default category names and safe word-boundary synonyms
  for (const [cat, synonyms] of Object.entries(CATEGORY_SYNONYMS)) {
    if (hasWord(q, cat.toLowerCase())) return cat;
    for (const syn of synonyms) {
      if (hasWord(q, syn)) return cat;
    }
  }

  return null;
}

function extractMentionedMerchant(q, expenses) {
  const titles = [...new Set(expenses.map((e) => String(e.title || '').trim()).filter(Boolean))];
  for (const title of titles) {
    const lowerTitle = title.toLowerCase();
    if (lowerTitle.length >= 3 && hasWord(q, lowerTitle)) {
      return title;
    }
    const firstWord = lowerTitle.split(/\s+/)[0];
    if (
      firstWord &&
      firstWord.length >= 4 &&
      !['bill', 'monthly', 'weekly', 'flat', 'friday', 'order', 'payment'].includes(firstWord) &&
      hasWord(q, firstWord)
    ) {
      return firstWord;
    }
  }
  return null;
}

export function answerLedgerQuestion({
  question,
  callerBalance,
  ledger,
  members = [],
  expenses = [],
  settlements = [],
  customCategories = [],
  nowDate = new Date(),
}) {
  const q = normalizeVoiceQuery(question);
  const { analytics, transfers, balances } = ledger;
  const timeframe = extractTimeframe(q, nowDate);
  const scopedExpenses = timeframe
    ? expenses.filter((e) => timeframe.filter(e.date))
    : expenses;
  const { members: mentionedMembers, mentionsSelf } = extractMentionedMembers(
    q,
    members,
    callerBalance
  );
  const recordedCats = Object.keys(
    analytics.categoryAllTime || analytics.categoryTotalsAllTime || {}
  );
  const categoryThisMonthMap =
    analytics.categoryThisMonth || analytics.categoryTotalsThisMonth || {};
  const mentionedCategory = extractMentionedCategory(q, customCategories, recordedCats);
  const mentionedMerchant = extractMentionedMerchant(q, expenses);

  const balanceByMemberId = new Map(balances.map((b) => [b.memberId, b]));
  const callerMember = callerBalance
    ? members.find((m) => m.id === callerBalance.memberId) || null
    : null;

  // 1. Pending settlements / two-party confirmation status
  if (hasWord(q, 'pending') || hasWord(q, 'unconfirmed') || hasWord(q, 'accept') || hasWord(q, 'waiting')) {
    const pending = settlements.filter((s) => s.status === 'pending');
    if (pending.length === 0) {
      return 'There are no pending settlements waiting for acceptance right now.';
    }
    const nameMap = Object.fromEntries(members.map((m) => [m.id, m.name]));
    const summary = pending
      .map(
        (s) =>
          `${nameMap[s.fromMemberId] || 'Flatmate'} → ${nameMap[s.toMemberId] || 'Flatmate'} for ${formatInr(s.amountPaise)}`
      )
      .join('; ');
    return `There ${pending.length === 1 ? 'is 1 pending settlement' : `are ${pending.length} pending settlements`} waiting for both parties to accept: ${summary}.`;
  }

  // 2. Pairwise owe check: "How much does Seema owe me?", "Do I owe Kunal?", "Does Rohan owe Priya?"
  const asksOwe =
    /\b(owe|owes|owed|pay|repay|settle|due)\b/i.test(q);
  const otherMembers = mentionedMembers.filter(
    (m) => !callerMember || m.id !== callerMember.id
  );

  if (asksOwe && ((mentionsSelf && otherMembers.length === 1) || mentionedMembers.length === 2)) {
    const partyA = mentionsSelf && callerMember ? callerMember : mentionedMembers[0];
    const partyB = mentionsSelf && callerMember ? otherMembers[0] : mentionedMembers[1];
    if (partyA && partyB) {
      const aToB = transfers.find(
        (t) => t.fromMemberId === partyA.id && t.toMemberId === partyB.id
      );
      const bToA = transfers.find(
        (t) => t.fromMemberId === partyB.id && t.toMemberId === partyA.id
      );
      if (aToB) {
        const subject = callerMember && partyA.id === callerMember.id ? 'You owe' : `${partyA.name} owes`;
        const object = callerMember && partyB.id === callerMember.id ? 'you' : partyB.name;
        return `In the current settlement plan, ${subject} ${object} ${formatInr(aToB.amountPaise)}.`;
      }
      if (bToA) {
        const subject = callerMember && partyB.id === callerMember.id ? 'You owe' : `${partyB.name} owes`;
        const object = callerMember && partyA.id === callerMember.id ? 'you' : partyA.name;
        return `In the current settlement plan, ${subject} ${object} ${formatInr(bToA.amountPaise)}.`;
      }
      const balA = balanceByMemberId.get(partyA.id);
      const balB = balanceByMemberId.get(partyB.id);
      const descA = balA
        ? balA.netBalancePaise < 0
          ? `${partyA.name} owes ${formatInr(-balA.netBalancePaise)} overall`
          : balA.netBalancePaise > 0
            ? `${partyA.name} is owed ${formatInr(balA.netBalancePaise)} overall`
            : `${partyA.name} is settled at ₹0`
        : '';
      const descB = balB
        ? balB.netBalancePaise < 0
          ? `${partyB.name} owes ${formatInr(-balB.netBalancePaise)} overall`
          : balB.netBalancePaise > 0
            ? `${partyB.name} is owed ${formatInr(balB.netBalancePaise)} overall`
            : `${partyB.name} is settled at ₹0`
        : '';
      return `There is no direct transfer needed between ${partyA.name} and ${partyB.name} right now (${descA}; ${descB}).`;
    }
  }

  // 3. "Who owes me?" / "Who has to pay me?" / "How much am I owed?"
  if (
    (/\bwho\s+(owes|has\s+to\s+pay|needs\s+to\s+pay|should\s+pay)\s+me\b/i.test(q) ||
      /\b(owed\s+to\s+me|am\s+i\s+owed|people\s+who\s+owe\s+me|folks\s+who\s+owe\s+me)\b/i.test(q)) &&
    callerBalance
  ) {
    const incoming = transfers.filter((t) => t.toMemberId === callerBalance.memberId);
    if (incoming.length > 0) {
      const list = incoming.map((t) => `${t.fromName} owes you ${formatInr(t.amountPaise)}`).join(', ');
      return `Total owed to you is ${formatInr(callerBalance.netBalancePaise)}: ${list}.`;
    }
    if (callerBalance.netBalancePaise < 0) {
      return `Nobody owes you right now—you actually owe the flat ${formatInr(-callerBalance.netBalancePaise)}.`;
    }
    return 'Nobody owes you money right now—you are all settled up at ₹0.';
  }

  // 4. "Who owes the most?" / "Who is owed the most?" / "Who has paid the most (bills / amount)?"
  if (
    /\bwho\s+(owes|has\s+to\s+pay|is\s+in\s+debt)\s+(the\s+)?(most|highest|largest)\b/i.test(q) ||
    /\b(biggest|highest|largest)\s+debtor\b/i.test(q) ||
    /\bowes\s+the\s+most\b/i.test(q)
  ) {
    if (!analytics.highestDebtor) {
      return 'Nobody owes anything right now—everyone in the flat is settled at ₹0.';
    }
    return `${analytics.highestDebtor.name} owes the most right now at ${formatInr(analytics.highestDebtor.owesPaise)}.`;
  }

  if (
    /\bwho\s+(is\s+owed|gets(\s+back)?)\s+(the\s+)?(most|highest|largest)\b/i.test(q) ||
    /\b(biggest|highest)\s+creditor\b/i.test(q)
  ) {
    if (!analytics.highestCreditor) {
      return 'Nobody is owed anything right now—everyone is settled at ₹0.';
    }
    return `${analytics.highestCreditor.name} is owed the most right now at ${formatInr(analytics.highestCreditor.owedPaise)}.`;
  }

  const asksWhoPaidMost =
    /\b(who|which\s+(person|flatmate|flatmates|roommate|member))\s+(has\s+|have\s+|had\s+|'s\s+)?(paid|spent|logged|added|covered|contributed)\s+(for\s+)?(the\s+)?(most|highest|largest|maximum|max)\b/i.test(
      q
    ) ||
    /\b(who|which\s+(person|flatmate|flatmates|roommate|member))\b.*\b(most\s+(number\s+of\s+)?(bills?|expenses?|transactions?|money|amount)|highest\s+(number\s+of\s+)?(bills?|amount|spend|total))\b/i.test(
      q
    ) ||
    /\b(top|biggest|highest)\s+(payer|spender)\b/i.test(q);

  if (asksWhoPaidMost) {
    const paidByMap = new Map(
      members.map((m) => [m.id, { id: m.id, name: m.name, paid: 0, count: 0 }])
    );
    for (const exp of scopedExpenses) {
      const payersInExp = new Set();
      for (const p of exp.payers || []) {
        const amt = Number(p.amountPaise) || 0;
        const entry = paidByMap.get(p.memberId);
        if (entry && amt > 0) {
          entry.paid += amt;
          if (!payersInExp.has(p.memberId)) {
            payersInExp.add(p.memberId);
            entry.count += 1;
          }
        }
      }
    }

    const periodLabel = timeframe ? timeframe.label : 'overall';
    const asksByCount =
      /\b(number\s+of\s+(bills?|expenses?|transactions?)|most\s+(number\s+of\s+)?(bills?|expenses?|transactions?|times)|highest\s+number\s+of\s+(bills?|expenses?|transactions?))\b/i.test(
        q
      );

    const byAmount = Array.from(paidByMap.values()).sort(
      (a, b) => b.paid - a.paid || b.count - a.count
    );
    const byCount = Array.from(paidByMap.values()).sort(
      (a, b) => b.count - a.count || b.paid - a.paid
    );

    if (!byAmount[0] || byAmount[0].paid === 0) {
      return `No expenses have been paid ${timeframe ? timeframe.label : 'yet'}.`;
    }

    if (asksByCount) {
      const topCount = byCount[0].count;
      const tied = byCount.filter((x) => x.count === topCount);
      const billWord = topCount === 1 ? 'bill' : 'bills';
      let response;
      if (tied.length > 1) {
        const names = tied.map((x) => x.name).join(' and ');
        const breakdown = tied.map((x) => `${x.name}: ${formatInr(x.paid)}`).join(', ');
        response = `${names} are tied for the most bills paid ${periodLabel} with ${topCount} ${billWord} each (${breakdown}).`;
      } else {
        response = `${byCount[0].name} has paid the most bills ${periodLabel} with ${topCount} ${billWord} (totaling ${formatInr(byCount[0].paid)} upfront).`;
      }
      if (byAmount[0].id !== byCount[0].id && byAmount[0].paid > byCount[0].paid) {
        response += ` By rupee value, ${byAmount[0].name} paid the highest amount at ${formatInr(byAmount[0].paid)} across ${byAmount[0].count} ${byAmount[0].count === 1 ? 'bill' : 'bills'}.`;
      }
      return response;
    }

    const topPaid = byAmount[0].paid;
    const tiedAmt = byAmount.filter((x) => x.paid === topPaid);
    if (tiedAmt.length > 1) {
      const names = tiedAmt.map((x) => x.name).join(' and ');
      return `${names} are tied for the highest amount paid ${periodLabel} at ${formatInr(topPaid)} each.`;
    }
    return `${byAmount[0].name} has paid the most ${periodLabel} with ${formatInr(byAmount[0].paid)} upfront across ${byAmount[0].count} ${byAmount[0].count === 1 ? 'bill' : 'bills'}.`;
  }

  // 5. "How much do I owe?" / "My balance" / "Who do I have to pay?" / "My net position"
  if (
    mentionsSelf &&
    otherMembers.length === 0 &&
    !mentionedCategory &&
    !mentionedMerchant &&
    /\b(owe|balance|position|settled|pay|dues|debt)\b/i.test(q) &&
    !/\bhow\s+much\s+did\s+i\s+(pay|spend)\b/i.test(q)
  ) {
    if (!callerBalance) {
      return 'I could not match your profile to a flat member yet.';
    }
    if (callerBalance.netBalancePaise < 0) {
      const myTransfers = transfers.filter((t) => t.fromMemberId === callerBalance.memberId);
      const detail =
        myTransfers.length > 0
          ? ` To settle up: ${myTransfers.map((t) => `pay ${t.toName} ${formatInr(t.amountPaise)}`).join(', ')}.`
          : '';
      return `You currently owe the flat ${formatInr(-callerBalance.netBalancePaise)}.${detail}`;
    }
    if (callerBalance.netBalancePaise > 0) {
      const incoming = transfers.filter((t) => t.toMemberId === callerBalance.memberId);
      const detail =
        incoming.length > 0
          ? ` (${incoming.map((t) => `${t.fromName} owes you ${formatInr(t.amountPaise)}`).join(', ')}).`
          : '.';
      return `You don't owe anything right now—your flatmates owe you ${formatInr(callerBalance.netBalancePaise)}${detail}`;
    }
    return 'You are completely settled up at ₹0 with your flatmates.';
  }

  // 6. Specific flatmate's balance ("What is Seema's balance?", "How much does Rohan owe?")
  if (
    mentionedMembers.length === 1 &&
    !mentionedCategory &&
    !mentionedMerchant &&
    /\b(owe|owes|owed|balance|position|settled|dues)\b/i.test(q)
  ) {
    const target = mentionedMembers[0];
    const b = balanceByMemberId.get(target.id);
    if (!b) return `I could not find balance details for ${target.name}.`;
    if (b.netBalancePaise < 0) {
      const out = transfers.filter((t) => t.fromMemberId === target.id);
      const detail =
        out.length > 0
          ? ` To settle up: ${out.map((t) => `pay ${t.toName} ${formatInr(t.amountPaise)}`).join(', ')}.`
          : '';
      return `${target.name} currently owes ${formatInr(-b.netBalancePaise)}.${detail}`;
    }
    if (b.netBalancePaise > 0) {
      return `${target.name} is owed ${formatInr(b.netBalancePaise)} by the flat.`;
    }
    return `${target.name} is completely settled at ₹0.`;
  }

  // 7. How to settle up / All balances / Who owes whom
  if (
    /\b(how\s+to\s+settle|settle\s+up|who\s+owes\s+whom|who\s+owes\s+who|all\s+balances|everyone'?s\s+balance|transfers)\b/i.test(
      q
    )
  ) {
    if (transfers.length === 0) {
      return 'Everyone in the flat is settled up at ₹0—no transfers needed.';
    }
    const list = transfers
      .map((t) => `${t.fromName} pays ${t.toName} ${formatInr(t.amountPaise)}`)
      .join('; ');
    return `To bring everyone to ₹0 in ${transfers.length} ${transfers.length === 1 ? 'transfer' : 'transfers'}: ${list}.`;
  }

  // 8. Person-specific spending/payments ("How much did Seema pay this month?", "How many bills did Seema pay?", "What did I spend on groceries?")
  const targetMemberForSpend =
    mentionedMembers.length === 1
      ? mentionedMembers[0]
      : mentionsSelf && callerMember && /\b(paid|pay|spent|spend|share|contributed)\b/i.test(q)
        ? callerMember
        : null;

  if (
    targetMemberForSpend &&
    (/\b(paid|pay|spent|spend|share|contributed|expenses?|bills?)\b/i.test(q) || mentionedCategory || mentionedMerchant)
  ) {
    let matching = scopedExpenses;
    if (mentionedMerchant) {
      matching = matching.filter((e) =>
        String(e.title || '').toLowerCase().includes(mentionedMerchant.toLowerCase())
      );
    } else if (mentionedCategory) {
      matching = matching.filter(
        (e) => String(e.category || '').toLowerCase() === mentionedCategory.toLowerCase()
      );
    }

    let paidPaise = 0;
    let sharePaise = 0;
    let count = 0;
    let paidCount = 0;
    for (const exp of matching) {
      const p = (exp.payers || [])
        .filter((x) => x.memberId === targetMemberForSpend.id)
        .reduce((a, b) => a + (Number(b.amountPaise) || 0), 0);
      const s = (exp.shares || [])
        .filter((x) => x.memberId === targetMemberForSpend.id)
        .reduce((a, b) => a + (Number(b.amountPaise) || 0), 0);
      if (p > 0 || s > 0) count++;
      if (p > 0) paidCount++;
      paidPaise += p;
      sharePaise += s;
    }

    const who =
      callerMember && targetMemberForSpend.id === callerMember.id
        ? 'You'
        : targetMemberForSpend.name;
    const scopeDesc = [
      mentionedMerchant ? `at ${mentionedMerchant}` : mentionedCategory ? `on ${mentionedCategory}` : '',
      timeframe ? timeframe.label : 'overall',
    ]
      .filter(Boolean)
      .join(' ');

    if (/\bhow\s+many\s+(bills?|expenses?)\b/i.test(q)) {
      return `${who} paid ${paidCount} ${paidCount === 1 ? 'bill' : 'bills'} upfront ${scopeDesc} totaling ${formatInr(paidPaise)} (participated in ${count} ${count === 1 ? 'bill' : 'bills'}).`;
    }
    if (/\bshare\b/i.test(q)) {
      return `${who === 'You' ? 'Your' : `${who}'s`} share ${scopeDesc} is ${formatInr(sharePaise)} (paid ${formatInr(paidPaise)} upfront across ${paidCount} ${paidCount === 1 ? 'bill' : 'bills'}).`;
    }
    return `${who} paid ${formatInr(paidPaise)} upfront ${scopeDesc} across ${paidCount} ${paidCount === 1 ? 'bill' : 'bills'}, with a share of ${formatInr(sharePaise)} across ${count} ${count === 1 ? 'bill' : 'bills'}.`;
  }

  // 9. Top / Biggest / Most expensive spending category
  const asksTopCategory =
    (/\bcategor(y|ies)\b/i.test(q) &&
      /\b(top|most|highest|biggest|largest|max|maximum|leading|main|primary|breakdown|rank|which|what|spend|spent|spending|expensive)\b/i.test(
        q
      )) ||
    /\b(where\s+(is|did|do)\s+(most|our|we)\s+(of\s+our\s+)?(money|spend|spending)|spending\s+breakdown|category\s+breakdown|breakdown)\b/i.test(
      q
    );

  if (asksTopCategory && !mentionedCategory) {
    const catStats = {};
    for (const exp of scopedExpenses) {
      const cat = exp.category || 'Other';
      if (!catStats[cat]) catStats[cat] = { category: cat, amount: 0, count: 0 };
      catStats[cat].amount += Number(exp.totalPaise) || 0;
      catStats[cat].count += 1;
    }

    const periodLabel = timeframe ? timeframe.label : 'overall';
    const asksCatByCount =
      /\b(number\s+of\s+(bills?|expenses?|transactions?)|most\s+(number\s+of\s+)?(bills?|expenses?|transactions?)|highest\s+number\s+of\s+(bills?|expenses?))\b/i.test(
        q
      );

    const ranked = Object.values(catStats).sort((a, b) =>
      asksCatByCount ? b.count - a.count || b.amount - a.amount : b.amount - a.amount || b.count - a.count
    );

    if (ranked.length === 0) {
      return `No expenses have been recorded ${timeframe ? timeframe.label : 'yet'}.`;
    }

    const winner = ranked[0];
    const billWord = winner.count === 1 ? 'bill' : 'bills';
    const top3 = ranked
      .slice(0, 3)
      .map((c, idx) =>
        asksCatByCount
          ? `${idx + 1}. ${c.category} (${c.count} ${c.count === 1 ? 'bill' : 'bills'}, ${formatInr(c.amount)})`
          : `${idx + 1}. ${c.category} (${formatInr(c.amount)})`
      )
      .join(', ');

    if (asksCatByCount) {
      return `The category with the most bills ${periodLabel} is ${winner.category} with ${winner.count} ${billWord} (${formatInr(winner.amount)}). Top categories: ${top3}.`;
    }
    return `Your top spending category ${periodLabel} is ${winner.category} at ${formatInr(winner.amount)} (${winner.count} ${billWord}). Top categories: ${top3}.`;
  }

  // 9b. Top / Biggest / Most expensive individual bills
  if (/\b(biggest|largest|highest|top|most\s+expensive)\b/i.test(q)) {
    const pool = timeframe
      ? scopedExpenses
      : hasWord(q, 'all time') || hasWord(q, 'ever')
        ? expenses
        : expenses.filter((e) => (e.date || '').slice(0, 7) === analytics.currentMonthKey);
    const label = timeframe ? timeframe.label : hasWord(q, 'all time') || hasWord(q, 'ever') ? 'all time' : 'this month';
    const sorted = [...pool].sort((a, b) => (Number(b.totalPaise) || 0) - (Number(a.totalPaise) || 0));
    if (sorted.length === 0) {
      return `No expenses have been logged for ${label} yet.`;
    }
    if (hasWord(q, 'top') && sorted.length > 1) {
      const topList = sorted
        .slice(0, 3)
        .map((e, i) => `${i + 1}. ${e.title} (${formatInr(e.totalPaise)})`)
        .join(', ');
      return `Top expenses ${label}: ${topList}.`;
    }
    const top = sorted[0];
    return `The biggest expense ${label} is ${top.title} (${top.category}) at ${formatInr(top.totalPaise)} on ${top.date}.`;
  }

  // 10. Recent / Last expenses
  if (/\b(recent|latest|last\s+bill|last\s+expense|last\s+transaction|what\s+did\s+we\s+log)\b/i.test(q)) {
    const list = [...scopedExpenses]
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, 3);
    if (list.length === 0) {
      return `No expenses found ${timeframe ? timeframe.label : 'yet'}.`;
    }
    const formatted = list
      .map((e) => `${e.title} (${formatInr(e.totalPaise)}, ${e.date})`)
      .join('; ');
    return `Most recent ${list.length === 1 ? 'expense' : `${list.length} expenses`}: ${formatted}.`;
  }

  // 11. Explicit Merchant / Title lookup (prioritized over broad category synonym when user names a specific merchant like "Swiggy")
  if (
    mentionedMerchant &&
    (!mentionedCategory || !hasWord(q, mentionedCategory.toLowerCase()))
  ) {
    const matches = scopedExpenses.filter((e) =>
      String(e.title || '').toLowerCase().includes(mentionedMerchant.toLowerCase())
    );
    const sum = matches.reduce((a, e) => a + (Number(e.totalPaise) || 0), 0);
    if (matches.length > 0) {
      return `Your flat has spent ${formatInr(sum)} on ${matches[0].title} across ${matches.length} ${matches.length === 1 ? 'bill' : 'bills'}${timeframe ? ` ${timeframe.label}` : ''}.`;
    }
  }

  // 12. Category spend (with timeframe!)
  if (mentionedCategory) {
    const inPeriod = scopedExpenses.filter(
      (e) => String(e.category || '').toLowerCase() === mentionedCategory.toLowerCase()
    );
    const allInCat = expenses.filter(
      (e) => String(e.category || '').toLowerCase() === mentionedCategory.toLowerCase()
    );
    const periodSum = inPeriod.reduce((a, e) => a + (Number(e.totalPaise) || 0), 0);
    const allSum = allInCat.reduce((a, e) => a + (Number(e.totalPaise) || 0), 0);
    const thisMonthSum = categoryThisMonthMap[mentionedCategory] || 0;

    if (timeframe) {
      return `Your flat spent ${formatInr(periodSum)} on ${mentionedCategory} ${timeframe.label} across ${inPeriod.length} ${inPeriod.length === 1 ? 'bill' : 'bills'} (${formatInr(allSum)} all-time).`;
    }
    return `Total spend on ${mentionedCategory} is ${formatInr(allSum)} across ${allInCat.length} ${allInCat.length === 1 ? 'bill' : 'bills'}, including ${formatInr(thisMonthSum)} this month.`;
  }

  // 13. Average monthly spend (ONLY when average / per month is actually asked!)
  if (
    hasWord(q, 'average') ||
    hasWord(q, 'avg') ||
    /\bper\s+month\b/i.test(q) ||
    /\bmonthly\s+(spend|expense|expenses|average|cost)\b/i.test(q)
  ) {
    if (analytics.monthCount === 0) {
      return 'There are no expenses recorded yet, so your average monthly spend is ₹0.';
    }
    return `Your flat's average monthly spend is ${formatInr(analytics.averageMonthlySpendPaise)} across ${analytics.monthCount} ${analytics.monthCount === 1 ? 'month' : 'months'}. This month (${analytics.currentMonthKey}), you have spent ${formatInr(analytics.thisMonthTotalPaise)} so far.`;
  }

  // 14. Total spend / Bill count (with timeframe)
  if (
    /\b(total|spent|spend|expense|expenses|bills|how\s+much|how\s+many)\b/i.test(q) ||
    timeframe
  ) {
    const scopedSum = scopedExpenses.reduce((a, e) => a + (Number(e.totalPaise) || 0), 0);
    if (timeframe) {
      return `Your flat spent ${formatInr(scopedSum)} ${timeframe.label} across ${scopedExpenses.length} ${scopedExpenses.length === 1 ? 'bill' : 'bills'}.`;
    }
    const allTotal = expenses.reduce((a, e) => a + (Number(e.totalPaise) || 0), 0);
    return `Your flat has spent ${formatInr(analytics.thisMonthTotalPaise)} this month and ${formatInr(allTotal)} across ${analytics.totalExpenseCount} recorded bills in total.`;
  }

  // 15. Clean helpful fallback
  const quickSummary = [
    `This month's flat spend is ${formatInr(analytics.thisMonthTotalPaise)}.`,
  ];
  if (callerBalance) {
    quickSummary.push(
      callerBalance.netBalancePaise < 0
        ? `You owe ${formatInr(-callerBalance.netBalancePaise)}.`
        : callerBalance.netBalancePaise > 0
          ? `Your flatmates owe you ${formatInr(callerBalance.netBalancePaise)}.`
          : 'You are settled at ₹0.'
    );
  }
  quickSummary.push(
    'Try asking things like "Who owes me money?", "How much did we spend on groceries this month?", or "How much does [name] owe me?".'
  );
  return quickSummary.join(' ');
}
