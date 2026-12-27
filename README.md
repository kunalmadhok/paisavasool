# PaisaVasool

A mobile-first flatmate expense, receipt-scanning, settlement, and voice-ledger web app in INR (₹).

- **Live App:** https://paisavasool.cloud.run

## Key Features

- **Deterministic Accounting Engine (`src/lib/ledger.ts`):** Integer-paise math with zero floating-point drift, multi-payer upfront bills, equal and unequal splits (by ₹ amount or `%` with Hamilton largest-remainder allocation), and minimum-transfer settlement recommendations.
- **Two-Party Settlement Confirmation & Custom Transfers:** Record suggested or custom flatmate transfers with two-party acceptance (`pending` → `confirmed`) and one-tap Email / SMS / WhatsApp payment reminders for flatmates who owe you.
- **Scan or Add Bills (`src/components/ScanExpenseSheet.tsx`, `lib/receiptParser.js`):** Capture a receipt photo directly from the mobile camera or upload from gallery, run in-browser OCR (`tesseract.js`) to extract merchant, total amount, date, and category across 11 default Indian flat categories plus custom flat categories, or enter bills manually.
- **Activity Feed & Filters (`src/components/ActivityScreen.tsx`):** Filter by All / Expenses / Settlements, Owed to Me / I Owe, Paid by, and Split with.
- **Voice & Chat Ledger Assistant (`lib/voiceAssistant.js`, `src/components/AskScreen.tsx`):** Live interim voice transcription and intent-based querying over balances, pairwise owes, category/merchant spend, timeframes, pending settlements, and top expenses.
- **Interactive First-Time Walkthrough (`src/components/OnboardingTour.tsx`):** Guided spotlight tour of every main section for new users.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, Tesseract.js
- **Backend:** Node.js 22, Express (`server.js`)
- **Auth & Database:** Firebase Authentication (Google Sign-In) + Cloud Firestore (`firestore.rules`)
- **Hosting:** Google Cloud Run (`asia-southeast1`)

## Local Development

```bash
# Install dependencies (Bun or npm)
bun install

# Run unit tests (24 tests across ledger, receipt parser, and voice assistant)
bun run test

# Build frontend
bun run build

# Start Express server
npm start
```

## Project Structure

- `src/` — React frontend components, Firebase client integration, and unit tests
- `lib/` — Shared receipt parser (`receiptParser.js`) and voice intent engine (`voiceAssistant.js`)
- `server.js` — Express API server (settlements, custom categories, AI ask & bill scan endpoints) + static frontend hosting
- `firestore.rules` — Firestore security rules enforcing flat membership, integer-paise invariants, and server-verified two-party settlements
