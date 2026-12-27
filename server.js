import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import { DEFAULT_CATEGORIES, parseReceiptText } from './lib/receiptParser.js';
import { answerLedgerQuestion } from './lib/voiceAssistant.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));

const adminApp =
  admin.apps.length > 0
    ? admin.app()
    : admin.initializeApp({
        projectId: firebaseConfig.projectId,
      });

const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
const authAdmin = admin.auth(adminApp);

const EXPENSE_CATEGORIES = [...DEFAULT_CATEGORIES];

const AVATAR_COLORS = [
  '#34D399',
  '#60A5FA',
  '#F472B6',
  '#FBBF24',
  '#A78BFA',
  '#FB923C',
  '#2DD4BF',
  '#F87171',
];

const app = express();
app.use(express.json({ limit: '10mb' }));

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

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeServerLedger(members, expenses, settlements) {
  const map = new Map();
  for (const m of members) {
    map.set(m.id, {
      memberId: m.id,
      name: m.name,
      email: m.email || '',
      uid: m.uid || null,
      totalPaidPaise: 0,
      totalOwedPaise: 0,
      settlementsPaidPaise: 0,
      settlementsReceivedPaise: 0,
      netBalancePaise: 0,
    });
  }

  for (const exp of expenses) {
    for (const p of exp.payers || []) {
      const e = map.get(p.memberId);
      if (e) e.totalPaidPaise += Number(p.amountPaise) || 0;
    }
    for (const s of exp.shares || []) {
      const e = map.get(s.memberId);
      if (e) e.totalOwedPaise += Number(s.amountPaise) || 0;
    }
  }

  const confirmedSettlements = settlements.filter(
    (st) => !st.status || st.status === 'confirmed'
  );

  for (const st of confirmedSettlements) {
    const from = map.get(st.fromMemberId);
    const to = map.get(st.toMemberId);
    const amt = Number(st.amountPaise) || 0;
    if (from && to && amt > 0) {
      from.settlementsPaidPaise += amt;
      to.settlementsReceivedPaise += amt;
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

  const debtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .map((b) => ({ memberId: b.memberId, name: b.name, remaining: -b.netBalancePaise }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const creditors = balances
    .filter((b) => b.netBalancePaise > 0)
    .map((b) => ({ memberId: b.memberId, name: b.name, remaining: b.netBalancePaise }))
    .sort((a, b) => b.remaining - a.remaining || a.name.localeCompare(b.name));

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amt = Math.min(d.remaining, c.remaining);
    if (amt > 0) {
      transfers.push({
        fromMemberId: d.memberId,
        fromName: d.name,
        toMemberId: c.memberId,
        toName: c.name,
        amountPaise: amt,
      });
      d.remaining -= amt;
      c.remaining -= amt;
    }
    if (d.remaining === 0) i++;
    if (c.remaining === 0) j++;
  }

  const currentMonthKey = todayIsoDate().slice(0, 7);
  const monthlyMap = new Map();
  const categoryAllTime = {};
  const categoryThisMonth = {};
  let thisMonthTotalPaise = 0;
  let biggestThisMonth = null;

  for (const exp of expenses) {
    const mk = (exp.date || '').slice(0, 7) || currentMonthKey;
    const amt = Number(exp.totalPaise) || 0;
    monthlyMap.set(mk, (monthlyMap.get(mk) || 0) + amt);
    categoryAllTime[exp.category] = (categoryAllTime[exp.category] || 0) + amt;
    if (mk === currentMonthKey) {
      thisMonthTotalPaise += amt;
      categoryThisMonth[exp.category] = (categoryThisMonth[exp.category] || 0) + amt;
      if (!biggestThisMonth || amt > biggestThisMonth.amountPaise) {
        biggestThisMonth = {
          title: exp.title,
          amountPaise: amt,
          category: exp.category,
          date: exp.date,
        };
      }
    }
  }

  const monthlyTotals = Array.from(monthlyMap.entries())
    .map(([month, totalPaise]) => ({ month, totalPaise }))
    .sort((a, b) => b.month.localeCompare(a.month));

  const totalAll = monthlyTotals.reduce((acc, m) => acc + m.totalPaise, 0);
  const averageMonthlySpendPaise =
    monthlyTotals.length > 0 ? Math.round(totalAll / monthlyTotals.length) : 0;

  const sortedDebtors = balances
    .filter((b) => b.netBalancePaise < 0)
    .sort((a, b) => a.netBalancePaise - b.netBalancePaise || a.name.localeCompare(b.name));
  const sortedCreditors = balances
    .filter((b) => b.netBalancePaise > 0)
    .sort((a, b) => b.netBalancePaise - a.netBalancePaise || a.name.localeCompare(b.name));

  let nextPayer = null;
  if (sortedDebtors.length > 0) {
    const top = sortedDebtors[0];
    nextPayer = {
      memberId: top.memberId,
      memberName: top.name,
      currentBalancePaise: top.netBalancePaise,
      allSettled: false,
      reason: `${top.name} currently owes ${formatInr(-top.netBalancePaise)}. Paying the next shared bill reduces extra settlement transfers.`,
    };
  } else if (balances.length > 0) {
    const leastPaid = [...balances].sort(
      (a, b) => a.totalPaidPaise - b.totalPaidPaise || a.name.localeCompare(b.name)
    )[0];
    nextPayer = {
      memberId: leastPaid.memberId,
      memberName: leastPaid.name,
      currentBalancePaise: 0,
      allSettled: true,
      reason: `Everyone is settled at ₹0. ${leastPaid.name} has paid the least upfront so far and is a fair pick for the next bill.`,
    };
  }

  return {
    balances,
    transfers,
    nextPayer,
    analytics: {
      currentMonthKey,
      thisMonthTotalPaise,
      averageMonthlySpendPaise,
      monthCount: monthlyTotals.length,
      monthlyTotals,
      categoryAllTime,
      categoryThisMonth,
      highestDebtor: sortedDebtors[0]
        ? { name: sortedDebtors[0].name, owesPaise: -sortedDebtors[0].netBalancePaise }
        : null,
      highestCreditor: sortedCreditors[0]
        ? { name: sortedCreditors[0].name, owedPaise: sortedCreditors[0].netBalancePaise }
        : null,
      biggestThisMonth,
      totalExpenseCount: expenses.length,
      totalSettlementCount: settlements.length,
    },
  };
}

async function callGemini(parts, jsonMode = false) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0.2,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    console.warn('Gemini API error:', resp.status, errText.slice(0, 200));
    return null;
  }

  const data = await resp.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof text === 'string' ? text.trim() : null;
}

async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: 'Missing Authorization bearer token.' });
    }
    const decoded = await authAdmin.verifyIdToken(match[1]);
    req.user = {
      uid: decoded.uid,
      email: (decoded.email || '').toLowerCase(),
      displayName: decoded.name || (decoded.email ? decoded.email.split('@')[0] : 'Flatmate'),
      photoUrl: decoded.picture || '',
    };
    return next();
  } catch (err) {
    console.error('Auth verification failed:', err?.message || err);
    return res.status(401).json({ error: 'Invalid or expired sign-in token.' });
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/auth/sync', requireAuth, async (req, res) => {
  try {
    const userRef = db.collection('users').doc(req.user.uid);
    const snap = await userRef.get();
    const existingFlatId = snap.exists ? snap.data()?.flatId || '' : '';
    const profile = {
      uid: req.user.uid,
      email: req.user.email,
      displayName: req.user.displayName.slice(0, 100),
      photoUrl: req.user.photoUrl.slice(0, 500),
      flatId: existingFlatId,
      updatedAt: new Date().toISOString(),
    };
    await userRef.set(profile, { merge: true });
    return res.json({ profile });
  } catch (err) {
    console.error('POST /api/auth/sync error:', err);
    return res.status(500).json({ error: 'Failed to sync user profile.' });
  }
});

app.post('/api/flats/create', requireAuth, async (req, res) => {
  try {
    const flatName = String(req.body?.name || '').trim().slice(0, 80);
    if (!flatName) {
      return res.status(400).json({ error: 'Please enter a flat name.' });
    }

    const extraMembers = Array.isArray(req.body?.flatmates) ? req.body.flatmates : [];
    const seedDemo = Boolean(req.body?.seedDemo);

    const creatorMember = {
      id: `m_${req.user.uid.slice(0, 10)}`,
      name: req.user.displayName.slice(0, 60),
      email: req.user.email,
      uid: req.user.uid,
      avatarColor: AVATAR_COLORS[0],
    };

    const members = [creatorMember];
    const seenEmails = new Set([req.user.email]);

    for (const raw of extraMembers.slice(0, 10)) {
      const name = String(raw?.name || '').trim().slice(0, 60);
      const email = String(raw?.email || '').trim().toLowerCase().slice(0, 160);
      if (!name) continue;
      if (email && seenEmails.has(email)) continue;
      if (email) seenEmails.add(email);
      members.push({
        id: `m_${crypto.randomBytes(5).toString('hex')}`,
        name,
        email,
        uid: null,
        avatarColor: AVATAR_COLORS[members.length % AVATAR_COLORS.length],
      });
    }

    if (seedDemo && members.length === 1) {
      const demoNames = [
        { name: 'Rohan', email: 'rohan@flat.demo' },
        { name: 'Priya', email: 'priya@flat.demo' },
        { name: 'Kabir', email: 'kabir@flat.demo' },
      ];
      for (const dm of demoNames) {
        members.push({
          id: `m_${crypto.randomBytes(5).toString('hex')}`,
          name: dm.name,
          email: dm.email,
          uid: null,
          avatarColor: AVATAR_COLORS[members.length % AVATAR_COLORS.length],
        });
      }
    }

    const flatRef = db.collection('flats').doc();
    const inviteCode = generateInviteCode();
    const nowIso = new Date().toISOString();

    const flatDoc = {
      name: flatName,
      inviteCode,
      currency: 'INR',
      createdBy: req.user.uid,
      memberUids: [req.user.uid],
      members,
      customCategories: [],
      createdAt: nowIso,
    };

    const batch = db.batch();
    batch.set(flatRef, flatDoc);
    batch.set(
      db.collection('users').doc(req.user.uid),
      {
        uid: req.user.uid,
        email: req.user.email,
        displayName: req.user.displayName.slice(0, 100),
        photoUrl: req.user.photoUrl.slice(0, 500),
        flatId: flatRef.id,
        updatedAt: nowIso,
      },
      { merge: true }
    );

    if (seedDemo && members.length >= 3) {
      const m0 = members[0];
      const m1 = members[1];
      const m2 = members[2];
      const m3 = members[3] || members[0];
      const today = todayIsoDate();
      const monthPrefix = today.slice(0, 7);

      const sampleExpenses = [
        {
          flatId: flatRef.id,
          title: 'BigBasket Weekly Groceries',
          category: 'Groceries',
          totalPaise: 240000,
          date: `${monthPrefix}-04`,
          aiExtracted: true,
          payers: [{ memberId: m0.id, amountPaise: 240000 }],
          shares: members.map((m, idx) => ({
            memberId: m.id,
            amountPaise:
              Math.floor(240000 / members.length) + (idx < 240000 % members.length ? 1 : 0),
          })),
          note: 'Vegetables, milk, atta & pantry staples',
          createdBy: req.user.uid,
          createdAt: nowIso,
        },
        {
          flatId: flatRef.id,
          title: 'BESCOM Electricity Bill',
          category: 'Utilities',
          totalPaise: 320000,
          date: `${monthPrefix}-08`,
          aiExtracted: true,
          payers: [
            { memberId: m0.id, amountPaise: 200000 },
            { memberId: m1.id, amountPaise: 120000 },
          ],
          shares: members.map((m, idx) => ({
            memberId: m.id,
            amountPaise:
              Math.floor(320000 / members.length) + (idx < 320000 % members.length ? 1 : 0),
          })),
          note: 'Split payment upfront by 2 flatmates',
          createdBy: req.user.uid,
          createdAt: nowIso,
        },
        {
          flatId: flatRef.id,
          title: 'Airtel Xstream Fiber Wi-Fi',
          category: 'Utilities',
          totalPaise: 117900,
          date: today,
          aiExtracted: true,
          payers: [{ memberId: m2.id, amountPaise: 117900 }],
          shares: members.map((m, idx) => ({
            memberId: m.id,
            amountPaise:
              Math.floor(117900 / members.length) + (idx < 117900 % members.length ? 1 : 0),
          })),
          note: 'Monthly 200 Mbps broadband plan',
          createdBy: req.user.uid,
          createdAt: nowIso,
        },
      ];

      if (members.length === 4) {
        sampleExpenses.push({
          flatId: flatRef.id,
          title: 'Swiggy Friday Dinner',
          category: 'Food and Dining',
          totalPaise: 145000,
          date: today,
          aiExtracted: false,
          payers: [{ memberId: m1.id, amountPaise: 145000 }],
          shares: [
            { memberId: m0.id, amountPaise: 40000 },
            { memberId: m1.id, amountPaise: 40000 },
            { memberId: m2.id, amountPaise: 35000 },
            { memberId: m3.id, amountPaise: 30000 },
          ],
          note: 'Unequal split by dishes ordered',
          createdBy: req.user.uid,
          createdAt: nowIso,
        });
      }

      for (const exp of sampleExpenses) {
        const expRef = flatRef.collection('expenses').doc();
        batch.set(expRef, exp);
      }
    }

    await batch.commit();
    return res.json({ flatId: flatRef.id, inviteCode });
  } catch (err) {
    console.error('POST /api/flats/create error:', err);
    return res.status(500).json({ error: 'Could not create flat right now.' });
  }
});

app.post('/api/flats/join', requireAuth, async (req, res) => {
  try {
    const inviteCode = String(req.body?.inviteCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    if (!inviteCode || inviteCode.length < 4) {
      return res.status(400).json({ error: 'Please enter a valid flat invite code.' });
    }

    const snap = await db
      .collection('flats')
      .where('inviteCode', '==', inviteCode)
      .limit(1)
      .get();

    if (snap.empty) {
      return res.status(404).json({ error: 'No flat found with that invite code.' });
    }

    const flatDoc = snap.docs[0];
    const data = flatDoc.data();
    const members = Array.isArray(data.members) ? [...data.members] : [];
    const memberUids = Array.isArray(data.memberUids) ? [...data.memberUids] : [];

    if (!memberUids.includes(req.user.uid)) {
      memberUids.push(req.user.uid);
    }

    const byUid = members.findIndex((m) => m.uid === req.user.uid);
    if (byUid === -1) {
      const byEmail = req.user.email
        ? members.findIndex(
            (m) => !m.uid && String(m.email || '').toLowerCase() === req.user.email
          )
        : -1;
      if (byEmail >= 0) {
        members[byEmail] = {
          ...members[byEmail],
          uid: req.user.uid,
          email: req.user.email,
          name: members[byEmail].name || req.user.displayName.slice(0, 60),
        };
      } else {
        members.push({
          id: `m_${req.user.uid.slice(0, 10)}`,
          name: req.user.displayName.slice(0, 60),
          email: req.user.email,
          uid: req.user.uid,
          avatarColor: AVATAR_COLORS[members.length % AVATAR_COLORS.length],
        });
      }
    }

    const nowIso = new Date().toISOString();
    const batch = db.batch();
    batch.update(flatDoc.ref, { members, memberUids });
    batch.set(
      db.collection('users').doc(req.user.uid),
      {
        uid: req.user.uid,
        email: req.user.email,
        displayName: req.user.displayName.slice(0, 100),
        photoUrl: req.user.photoUrl.slice(0, 500),
        flatId: flatDoc.id,
        updatedAt: nowIso,
      },
      { merge: true }
    );
    await batch.commit();

    return res.json({ flatId: flatDoc.id, flatName: data.name });
  } catch (err) {
    console.error('POST /api/flats/join error:', err);
    return res.status(500).json({ error: 'Could not join flat right now.' });
  }
});

app.post('/api/flats/members', requireAuth, async (req, res) => {
  try {
    const flatId = String(req.body?.flatId || '').trim();
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);

    if (!flatId || !name) {
      return res.status(400).json({ error: 'Flatmate name is required.' });
    }

    const flatRef = db.collection('flats').doc(flatId);
    const snap = await flatRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Flat not found.' });
    }

    const data = snap.data();
    if (!Array.isArray(data.memberUids) || !data.memberUids.includes(req.user.uid)) {
      return res.status(403).json({ error: 'You are not a member of this flat.' });
    }

    const members = Array.isArray(data.members) ? [...data.members] : [];
    if (members.length >= 12) {
      return res.status(400).json({ error: 'Maximum of 12 flatmates per flat reached.' });
    }

    if (email && members.some((m) => String(m.email || '').toLowerCase() === email)) {
      return res.status(400).json({ error: 'A flatmate with this email is already in the flat.' });
    }

    const newMember = {
      id: `m_${crypto.randomBytes(5).toString('hex')}`,
      name,
      email,
      uid: null,
      avatarColor: AVATAR_COLORS[members.length % AVATAR_COLORS.length],
    };
    members.push(newMember);
    await flatRef.update({ members });

    return res.json({ member: newMember });
  } catch (err) {
    console.error('POST /api/flats/members error:', err);
    return res.status(500).json({ error: 'Could not add flatmate.' });
  }
});

app.post('/api/flats/categories', requireAuth, async (req, res) => {
  try {
    const flatId = String(req.body?.flatId || '').trim();
    const rawName = String(req.body?.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);

    if (!flatId || !rawName) {
      return res.status(400).json({ error: 'Category name is required.' });
    }

    const flatRef = db.collection('flats').doc(flatId);
    const snap = await flatRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Flat not found.' });
    }

    const data = snap.data();
    if (!Array.isArray(data.memberUids) || !data.memberUids.includes(req.user.uid)) {
      return res.status(403).json({ error: 'You are not a member of this flat.' });
    }

    const existingDefault = EXPENSE_CATEGORIES.find(
      (c) => c.toLowerCase() === rawName.toLowerCase()
    );
    const customCategories = Array.isArray(data.customCategories) ? [...data.customCategories] : [];

    if (existingDefault) {
      return res.json({ category: existingDefault, customCategories });
    }

    const existingCustom = customCategories.find(
      (c) => String(c).toLowerCase() === rawName.toLowerCase()
    );
    if (existingCustom) {
      return res.json({ category: existingCustom, customCategories });
    }

    if (customCategories.length >= 30) {
      return res.status(400).json({ error: 'Maximum of 30 custom categories reached.' });
    }

    customCategories.push(rawName);
    await flatRef.update({ customCategories });

    return res.json({ category: rawName, customCategories });
  } catch (err) {
    console.error('POST /api/flats/categories error:', err);
    return res.status(500).json({ error: 'Could not save new category.' });
  }
});

app.post('/api/settlements/create', requireAuth, async (req, res) => {
  try {
    const flatId = String(req.body?.flatId || '').trim();
    const fromMemberId = String(req.body?.fromMemberId || '').trim();
    const toMemberId = String(req.body?.toMemberId || '').trim();
    const amountPaise = Math.round(Number(req.body?.amountPaise) || 0);
    const customNote = String(req.body?.note || '').trim().slice(0, 200);
    const isFullMarkPaid = Boolean(req.body?.isFullMarkPaid);

    if (!flatId || !fromMemberId || !toMemberId) {
      return res.status(400).json({ error: 'Flat and both flatmates are required.' });
    }
    if (fromMemberId === toMemberId) {
      return res.status(400).json({ error: 'Sender and receiver must be different flatmates.' });
    }
    if (!Number.isInteger(amountPaise) || amountPaise <= 0 || amountPaise > 1000000000) {
      return res.status(400).json({ error: 'Amount must be greater than ₹0.' });
    }

    const flatRef = db.collection('flats').doc(flatId);
    const flatSnap = await flatRef.get();
    if (!flatSnap.exists) {
      return res.status(404).json({ error: 'Flat not found.' });
    }
    const flatData = flatSnap.data();
    if (!Array.isArray(flatData.memberUids) || !flatData.memberUids.includes(req.user.uid)) {
      return res.status(403).json({ error: 'You are not a member of this flat.' });
    }

    const members = Array.isArray(flatData.members) ? flatData.members : [];
    const fromMember = members.find((m) => m.id === fromMemberId);
    const toMember = members.find((m) => m.id === toMemberId);
    const callerMember = members.find((m) => m.uid === req.user.uid);
    if (!fromMember || !toMember || !callerMember) {
      return res.status(400).json({ error: 'Selected flatmate not found in this flat.' });
    }

    const bothSignedIn = Boolean(fromMember.uid && toMember.uid);
    const callerIsParty =
      callerMember.id === fromMember.id || callerMember.id === toMember.id;
    const requireTwoParty = isFullMarkPaid && bothSignedIn && callerIsParty;

    const status = requireTwoParty ? 'pending' : 'confirmed';
    const acceptedByMemberIds = requireTwoParty
      ? [callerMember.id]
      : [fromMember.id, toMember.id];
    const note = customNote || `${fromMember.name} settled with ${toMember.name}`;

    const docRef = flatRef.collection('settlements').doc();
    await docRef.set({
      flatId,
      fromMemberId: fromMember.id,
      toMemberId: toMember.id,
      amountPaise,
      date: todayIsoDate(),
      note,
      status,
      acceptedByMemberIds,
      createdBy: req.user.uid,
      createdAt: new Date().toISOString(),
    });

    const otherName =
      callerMember.id === fromMember.id ? toMember.name : fromMember.name;

    return res.json({
      id: docRef.id,
      status,
      waitingForName: requireTwoParty ? otherName : null,
    });
  } catch (err) {
    console.error('POST /api/settlements/create error:', err);
    return res.status(500).json({ error: 'Could not record settlement right now.' });
  }
});

app.post('/api/settlements/accept', requireAuth, async (req, res) => {
  try {
    const flatId = String(req.body?.flatId || '').trim();
    const settlementId = String(req.body?.settlementId || '').trim();
    if (!flatId || !settlementId) {
      return res.status(400).json({ error: 'Flat ID and settlement ID are required.' });
    }

    const flatSnap = await db.collection('flats').doc(flatId).get();
    if (!flatSnap.exists) {
      return res.status(404).json({ error: 'Flat not found.' });
    }
    const flatData = flatSnap.data();
    if (!Array.isArray(flatData.memberUids) || !flatData.memberUids.includes(req.user.uid)) {
      return res.status(403).json({ error: 'You are not a member of this flat.' });
    }

    const callerMember = (flatData.members || []).find((m) => m.uid === req.user.uid);
    if (!callerMember) {
      return res.status(403).json({ error: 'Member profile not found in this flat.' });
    }

    const setRef = db.collection('flats').doc(flatId).collection('settlements').doc(settlementId);
    const setSnap = await setRef.get();
    if (!setSnap.exists) {
      return res.status(404).json({ error: 'Settlement not found.' });
    }

    const s = setSnap.data();
    if (s.status === 'confirmed') {
      return res.json({ status: 'confirmed', acceptedByMemberIds: s.acceptedByMemberIds || [] });
    }

    if (callerMember.id !== s.fromMemberId && callerMember.id !== s.toMemberId) {
      return res.status(403).json({ error: 'Only the two parties in this transfer can accept it.' });
    }

    const accepted = new Set(Array.isArray(s.acceptedByMemberIds) ? s.acceptedByMemberIds : []);
    accepted.add(callerMember.id);
    const acceptedList = Array.from(accepted);
    const bothAccepted = accepted.has(s.fromMemberId) && accepted.has(s.toMemberId);
    const nextStatus = bothAccepted ? 'confirmed' : 'pending';

    await setRef.update({
      acceptedByMemberIds: acceptedList,
      status: nextStatus,
    });

    return res.json({ status: nextStatus, acceptedByMemberIds: acceptedList });
  } catch (err) {
    console.error('POST /api/settlements/accept error:', err);
    return res.status(500).json({ error: 'Could not accept settlement right now.' });
  }
});

app.post('/api/settlements/decline', requireAuth, async (req, res) => {
  try {
    const flatId = String(req.body?.flatId || '').trim();
    const settlementId = String(req.body?.settlementId || '').trim();
    if (!flatId || !settlementId) {
      return res.status(400).json({ error: 'Flat ID and settlement ID are required.' });
    }

    const flatSnap = await db.collection('flats').doc(flatId).get();
    if (!flatSnap.exists) {
      return res.status(404).json({ error: 'Flat not found.' });
    }
    const flatData = flatSnap.data();
    if (!Array.isArray(flatData.memberUids) || !flatData.memberUids.includes(req.user.uid)) {
      return res.status(403).json({ error: 'You are not a member of this flat.' });
    }

    const callerMember = (flatData.members || []).find((m) => m.uid === req.user.uid);
    const setRef = db.collection('flats').doc(flatId).collection('settlements').doc(settlementId);
    const setSnap = await setRef.get();
    if (!setSnap.exists) {
      return res.status(404).json({ error: 'Settlement not found.' });
    }

    const s = setSnap.data();
    if (s.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending settlements can be declined.' });
    }

    const isParty =
      callerMember &&
      (callerMember.id === s.fromMemberId || callerMember.id === s.toMemberId);
    const isCreator = s.createdBy === req.user.uid || flatData.createdBy === req.user.uid;
    if (!isParty && !isCreator) {
      return res.status(403).json({ error: 'Not authorized to decline this settlement.' });
    }

    await setRef.delete();
    return res.json({ deleted: true });
  } catch (err) {
    console.error('POST /api/settlements/decline error:', err);
    return res.status(500).json({ error: 'Could not cancel pending settlement.' });
  }
});

app.post('/api/ai/scan-bill', requireAuth, async (req, res) => {
  try {
    const imageBase64 = String(req.body?.imageBase64 || '');
    const mimeType = String(req.body?.mimeType || 'image/jpeg');
    const fileName = String(req.body?.fileName || '');
    const ocrText = String(req.body?.ocrText || '').slice(0, 20000);
    const customCategories = Array.isArray(req.body?.customCategories)
      ? req.body.customCategories.map((c) => String(c || '').trim().slice(0, 40)).filter(Boolean)
      : [];

    if (!imageBase64 && !ocrText) {
      return res.status(400).json({ error: 'Bill image or receipt text is required.' });
    }

    const allowedCategories = [...EXPENSE_CATEGORIES];
    const seen = new Set(allowedCategories.map((c) => c.toLowerCase()));
    for (const c of customCategories) {
      if (!seen.has(c.toLowerCase())) {
        seen.add(c.toLowerCase());
        allowedCategories.push(c);
      }
    }

    if (imageBase64) {
      const prompt = [
        'You are reading an Indian household bill, receipt, UPI screenshot, or invoice for flatmates.',
        `Return STRICT JSON with keys: title (short Merchant Name, max 50 chars), totalInr (final payable total amount in INR as a number, e.g. 450.50, or null if unreadable), date (YYYY-MM-DD, or "${todayIsoDate()}" if missing), category (MUST be exactly one of: ${allowedCategories.join(', ')}), confidence ("high" | "medium" | "low").`,
        'Do not include markdown fences or extra text.',
      ].join(' ');

      const geminiRaw = await callGemini(
        [
          { text: prompt },
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
        ],
        true
      );

      if (geminiRaw) {
        try {
          const cleaned = geminiRaw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          const parsed = JSON.parse(cleaned);
          const matchedCat =
            allowedCategories.find(
              (c) => c.toLowerCase() === String(parsed.category || '').toLowerCase()
            ) || 'Groceries';
          const totalNum =
            typeof parsed.totalInr === 'number' &&
            Number.isFinite(parsed.totalInr) &&
            parsed.totalInr > 0
              ? Math.round(parsed.totalInr * 100) / 100
              : null;
          const date =
            typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
              ? parsed.date
              : todayIsoDate();
          return res.json({
            title: String(parsed.title || '').trim().slice(0, 80) || `${matchedCat} Bill`,
            totalInr: totalNum,
            date,
            category: matchedCat,
            confidence: ['high', 'medium', 'low'].includes(parsed.confidence)
              ? parsed.confidence
              : 'medium',
            aiUsed: true,
          });
        } catch (parseErr) {
          console.warn('Could not parse bill scan JSON:', parseErr?.message || parseErr);
        }
      }
    }

    const parsed = parseReceiptText(ocrText, fileName, customCategories);
    const extractedParts = [];
    if (parsed.title) extractedParts.push(`Merchant: ${parsed.title}`);
    if (parsed.totalInr !== null) extractedParts.push(`Total: ₹${parsed.totalInr}`);
    if (parsed.category) extractedParts.push(`Category: ${parsed.category}`);

    return res.json({
      title: parsed.title,
      totalInr: parsed.totalInr,
      date: parsed.date,
      category: parsed.category,
      confidence: parsed.confidence,
      aiUsed: Boolean(parsed.hasOcrText && (parsed.title || parsed.totalInr !== null)),
      message: parsed.hasOcrText
        ? `Extracted from bill — ${extractedParts.join(' · ')}. Edit any field if needed.`
        : 'Bill image attached, but text was hard to read. Confirm the merchant, total & category below.',
    });
  } catch (err) {
    console.error('POST /api/ai/scan-bill error:', err);
    return res.status(500).json({ error: 'Bill scan failed. You can still enter details manually.' });
  }
});

app.post('/api/ai/ask', requireAuth, async (req, res) => {
  try {
    const flatId = String(req.body?.flatId || '').trim();
    const question = String(req.body?.question || '').trim().slice(0, 400);

    if (!flatId || !question) {
      return res.status(400).json({ error: 'Please ask a question.' });
    }

    const flatSnap = await db.collection('flats').doc(flatId).get();
    if (!flatSnap.exists) {
      return res.status(404).json({ error: 'Flat not found.' });
    }
    const flatData = flatSnap.data();
    if (!Array.isArray(flatData.memberUids) || !flatData.memberUids.includes(req.user.uid)) {
      return res.status(403).json({ error: 'You are not a member of this flat.' });
    }

    const [expSnap, setSnap] = await Promise.all([
      db.collection('flats').doc(flatId).collection('expenses').orderBy('date', 'desc').limit(200).get(),
      db.collection('flats').doc(flatId).collection('settlements').orderBy('date', 'desc').limit(200).get(),
    ]);

    const expenses = expSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const settlements = setSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const members = Array.isArray(flatData.members) ? flatData.members : [];

    const ledger = computeServerLedger(members, expenses, settlements);
    const callerBalance = ledger.balances.find((b) => b.uid === req.user.uid) || null;

    const snapshot = {
      flatName: flatData.name,
      askingUser: callerBalance
        ? {
            name: callerBalance.name,
            netBalanceInr: formatInr(callerBalance.netBalancePaise, true),
            status:
              callerBalance.netBalancePaise < 0
                ? `owes ${formatInr(-callerBalance.netBalancePaise)}`
                : callerBalance.netBalancePaise > 0
                  ? `is owed ${formatInr(callerBalance.netBalancePaise)}`
                  : 'settled at ₹0',
          }
        : null,
      balances: ledger.balances.map((b) => ({
        name: b.name,
        netBalanceInr: formatInr(b.netBalancePaise, true),
        totalPaidInr: formatInr(b.totalPaidPaise),
        totalOwedInr: formatInr(b.totalOwedPaise),
      })),
      minimumSettlementTransfers: ledger.transfers.map((t) => ({
        from: t.fromName,
        to: t.toName,
        amountInr: formatInr(t.amountPaise),
      })),
      nextPayerRecommendation: ledger.nextPayer
        ? {
            person: ledger.nextPayer.memberName,
            reason: ledger.nextPayer.reason,
          }
        : null,
      analytics: {
        currentMonth: ledger.analytics.currentMonthKey,
        thisMonthSpendInr: formatInr(ledger.analytics.thisMonthTotalPaise),
        averageMonthlySpendInr: formatInr(ledger.analytics.averageMonthlySpendPaise),
        monthCount: ledger.analytics.monthCount,
        categorySpendThisMonth: Object.fromEntries(
          Object.entries(ledger.analytics.categoryThisMonth).map(([k, v]) => [k, formatInr(v)])
        ),
        categorySpendAllTime: Object.fromEntries(
          Object.entries(ledger.analytics.categoryAllTime).map(([k, v]) => [k, formatInr(v)])
        ),
        highestDebtor: ledger.analytics.highestDebtor
          ? {
              name: ledger.analytics.highestDebtor.name,
              owesInr: formatInr(ledger.analytics.highestDebtor.owesPaise),
            }
          : null,
        biggestExpenseThisMonth: ledger.analytics.biggestThisMonth
          ? {
              title: ledger.analytics.biggestThisMonth.title,
              category: ledger.analytics.biggestThisMonth.category,
              amountInr: formatInr(ledger.analytics.biggestThisMonth.amountPaise),
              date: ledger.analytics.biggestThisMonth.date,
            }
          : null,
      },
      recentExpenses: expenses.slice(0, 15).map((e) => ({
        title: e.title,
        category: e.category,
        amountInr: formatInr(e.totalPaise),
        date: e.date,
      })),
    };

    const aiPrompt = [
      'You are PaisaVasool Assistant for Indian flatmates. Answer the question below in 1 to 3 short, friendly, crystal-clear sentences using ₹ formatting.',
      'Use ONLY the numbers and facts in the JSON snapshot. Never invent figures or upcoming due dates. This assistant is read-only.',
      `JSON Snapshot:\n${JSON.stringify(snapshot)}`,
      `User Question: ${question}`,
    ].join('\n\n');

    const geminiAnswer = await callGemini([{ text: aiPrompt }], false);
    const answer =
      geminiAnswer ||
      answerLedgerQuestion({
        question,
        callerBalance,
        ledger,
        members,
        expenses,
        settlements,
        customCategories: Array.isArray(flatData.customCategories)
          ? flatData.customCategories
          : [],
      });

    return res.json({
      answer,
      aiUsed: Boolean(geminiAnswer),
    });
  } catch (err) {
    console.error('POST /api/ai/ask error:', err);
    return res.status(500).json({ error: 'Could not answer that question right now.' });
  }
});

// Serve built SPA in production
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`PaisaVasool server running at http://localhost:${port}`);
});
