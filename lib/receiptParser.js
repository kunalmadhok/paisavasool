export const DEFAULT_CATEGORIES = [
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
];

const KNOWN_MERCHANTS = [
  // Groceries
  { patterns: ['bigbasket', 'big basket'], name: 'BigBasket', category: 'Groceries' },
  { patterns: ['blinkit'], name: 'Blinkit', category: 'Groceries' },
  { patterns: ['zepto'], name: 'Zepto', category: 'Groceries' },
  { patterns: ['instamart', 'swiggy instamart'], name: 'Swiggy Instamart', category: 'Groceries' },
  { patterns: ['dmart', 'd-mart', 'avenue supermarts'], name: 'DMart', category: 'Groceries' },
  { patterns: ['reliance fresh', 'reliance smart', 'jiomart'], name: 'Reliance Smart', category: 'Groceries' },
  { patterns: ['more supermarket', 'more retail'], name: 'More Supermarket', category: 'Groceries' },
  { patterns: ['star bazaar'], name: 'Star Bazaar', category: 'Groceries' },
  { patterns: ['natures basket', "nature's basket"], name: "Nature's Basket", category: 'Groceries' },
  { patterns: ['licious'], name: 'Licious', category: 'Groceries' },
  { patterns: ['country delight', 'milkbasket'], name: 'MilkBasket', category: 'Groceries' },
  // Food and Dining
  { patterns: ['swiggy'], name: 'Swiggy', category: 'Food and Dining' },
  { patterns: ['zomato'], name: 'Zomato', category: 'Food and Dining' },
  { patterns: ['starbucks'], name: 'Starbucks', category: 'Food and Dining' },
  { patterns: ['third wave'], name: 'Third Wave Coffee', category: 'Food and Dining' },
  { patterns: ['blue tokai'], name: 'Blue Tokai Coffee', category: 'Food and Dining' },
  { patterns: ['domino', "domino's"], name: "Domino's Pizza", category: 'Food and Dining' },
  { patterns: ['pizza hut'], name: 'Pizza Hut', category: 'Food and Dining' },
  { patterns: ['mcdonald'], name: "McDonald's", category: 'Food and Dining' },
  { patterns: ['kfc', 'kentucky fried'], name: 'KFC', category: 'Food and Dining' },
  { patterns: ['haldiram'], name: "Haldiram's", category: 'Food and Dining' },
  { patterns: ['burger king'], name: 'Burger King', category: 'Food and Dining' },
  { patterns: ['subway'], name: 'Subway', category: 'Food and Dining' },
  { patterns: ['barbeque nation'], name: 'Barbeque Nation', category: 'Food and Dining' },
  { patterns: ['chai point'], name: 'Chai Point', category: 'Food and Dining' },
  { patterns: ['eatclub', 'box8', 'faasos', 'behrouz'], name: 'Food Delivery', category: 'Food and Dining' },
  // Utilities
  { patterns: ['bescom'], name: 'BESCOM Electricity', category: 'Utilities' },
  { patterns: ['tata power'], name: 'Tata Power', category: 'Utilities' },
  { patterns: ['adani electricity'], name: 'Adani Electricity', category: 'Utilities' },
  { patterns: ['msedcl', 'mahavitaran', 'bses', 'cesc', 'tneb', 'tangedco'], name: 'Electricity Bill', category: 'Utilities' },
  { patterns: ['airtel xstream', 'airtel fiber', 'bharti airtel', 'airtel'], name: 'Airtel', category: 'Utilities' },
  { patterns: ['jiofiber', 'jio fiber', 'reliance jio'], name: 'JioFiber', category: 'Utilities' },
  { patterns: ['act fibernet', 'atria convergence'], name: 'ACT Fibernet', category: 'Utilities' },
  { patterns: ['indane', 'hp gas', 'bharatgas', 'bharat gas', 'mahanagar gas', 'igl'], name: 'Gas Utility', category: 'Utilities' },
  { patterns: ['bwssb', 'water board', 'jal board'], name: 'Water Bill', category: 'Utilities' },
  // Petrol
  { patterns: ['indian oil', 'indianoil', 'iocl'], name: 'IndianOil', category: 'Petrol' },
  { patterns: ['bharat petroleum', 'bpcl'], name: 'Bharat Petroleum', category: 'Petrol' },
  { patterns: ['hindustan petroleum', 'hpcl', 'hp petrol'], name: 'HP Petrol Pump', category: 'Petrol' },
  { patterns: ['shell india', 'shell fuel', 'shell petrol', 'shell select'], name: 'Shell Fuel', category: 'Petrol' },
  { patterns: ['nayara', 'jio-bp'], name: 'Fuel Station', category: 'Petrol' },
  // Transport
  { patterns: ['uber'], name: 'Uber', category: 'Transport' },
  { patterns: ['ola cabs', 'ani technologies', 'ola'], name: 'Ola', category: 'Transport' },
  { patterns: ['rapido'], name: 'Rapido', category: 'Transport' },
  { patterns: ['namma yatri'], name: 'Namma Yatri', category: 'Transport' },
  { patterns: ['blusmart', 'blu smart'], name: 'BluSmart', category: 'Transport' },
  { patterns: ['irctc'], name: 'IRCTC', category: 'Transport' },
  { patterns: ['redbus'], name: 'redBus', category: 'Transport' },
  { patterns: ['indigo', 'interglobe aviation'], name: 'IndiGo', category: 'Transport' },
  { patterns: ['dmrc', 'bmrcl', 'namma metro', 'delhi metro', 'mumbai metro'], name: 'Metro Rail', category: 'Transport' },
  { patterns: ['fastag', 'nhai'], name: 'FASTag Toll', category: 'Transport' },
  // Health
  { patterns: ['apollo pharmacy', 'apollo hospitals', 'apollo'], name: 'Apollo Pharmacy', category: 'Health' },
  { patterns: ['medplus'], name: 'MedPlus', category: 'Health' },
  { patterns: ['1mg', 'tata 1mg'], name: 'Tata 1mg', category: 'Health' },
  { patterns: ['pharmeasy'], name: 'PharmEasy', category: 'Health' },
  { patterns: ['netmeds'], name: 'Netmeds', category: 'Health' },
  { patterns: ['practo', 'lal pathlabs', 'thyrocare', 'metropolis'], name: 'Diagnostics & Clinic', category: 'Health' },
  { patterns: ['cult.fit', 'cultfit'], name: 'cult.fit', category: 'Health' },
  // Entertainment
  { patterns: ['bookmyshow'], name: 'BookMyShow', category: 'Entertainment' },
  { patterns: ['pvr', 'inox', 'cinepolis'], name: 'PVR INOX', category: 'Entertainment' },
  { patterns: ['netflix'], name: 'Netflix', category: 'Entertainment' },
  { patterns: ['spotify'], name: 'Spotify', category: 'Entertainment' },
  { patterns: ['hotstar', 'disney+'], name: 'JioHotstar', category: 'Entertainment' },
  // Gifts
  { patterns: ['ferns n petals', 'fnp'], name: 'Ferns N Petals', category: 'Gifts' },
  { patterns: ['igp.com', 'archies', 'floweraura'], name: 'Gift Shop', category: 'Gifts' },
  // Rent
  { patterns: ['nobroker', 'mygate', 'adda', 'rentomojo'], name: 'Rent / Society', category: 'Rent' },
  // Maid/Cook
  { patterns: ['urban company', 'urbanclap', 'bookmybai', 'snabbit'], name: 'Urban Company', category: 'Maid/Cook' },
];

const CATEGORY_KEYWORDS = {
  Rent: ['rent', 'house rent', 'flat rent', 'lease', 'landlord', 'maintenance', 'society charges', 'brokerage', 'security deposit'],
  Utilities: ['electricity', 'electric', 'power bill', 'kwh', 'units consumed', 'broadband', 'wi-fi', 'wifi', 'internet', 'fiber', 'water bill', 'gas cylinder', 'lpg', 'piped gas', 'dth', 'postpaid', 'utility', 'tariff'],
  Groceries: ['grocery', 'groceries', 'supermarket', 'kirana', 'vegetables', 'fruits', 'milk', 'paneer', 'curd', 'atta', 'rice', 'dal', 'eggs', 'bread', 'butter', 'sugar', 'oil', 'onion', 'tomato', 'potato', 'mart', 'bazaar', 'fresh'],
  'Food and Dining': ['restaurant', 'cafe', 'coffee', 'bistro', 'kitchen', 'bakery', 'sweets', 'biryani', 'pizza', 'burger', 'dosa', 'idli', 'thali', 'paneer tikka', 'naan', 'roti', 'chai', 'tea', 'dining', 'dine-in', 'takeaway', 'table no', 'waiter', 'fssai', 'food', 'bar', 'pub', 'grill'],
  Transport: ['cab', 'taxi', 'auto', 'rickshaw', 'ride', 'trip fare', 'pickup', 'drop', 'km', 'metro', 'train', 'bus', 'flight', 'boarding', 'toll', 'parking', 'airport', 'commute'],
  Petrol: ['petrol', 'diesel', 'fuel', 'cng', 'pump', 'nozzle', 'litre', 'ltr', 'density', 'rate/ltr', 'speed petrol', 'xp95', 'power petrol', 'filling station', 'service station'],
  'Maid/Cook': ['maid', 'cook', 'househelp', 'housekeeping', 'domestic help', 'cleaner', 'cleaning', 'didi', 'bhaiya', 'laundry', 'ironing'],
  Gifts: ['gift', 'bouquet', 'flower', 'hamper', 'birthday', 'anniversary', 'present', 'greeting card', 'wrapping'],
  Udhaar: ['udhaar', 'udhar', 'loan', 'borrowed', 'borrow', 'lent', 'advance', 'iou', 'cash lend'],
  Health: ['pharmacy', 'medical', 'chemist', 'hospital', 'clinic', 'doctor', 'dr.', 'tablet', 'capsule', 'syrup', 'prescription', 'diagnostic', 'pathology', 'lab test', 'dental', 'health', 'medicine', 'mg', 'rx'],
  Entertainment: ['movie', 'cinema', 'ticket', 'seat', 'screen', 'auditorium', 'popcorn', 'concert', 'bowling', 'gaming', 'arcade', 'club', 'entry pass', 'showtime', 'entertainment', 'subscription'],
};

const NOISE_HEADER_PATTERNS = [
  /^tax\s*invoice$/i,
  /^retail\s*invoice$/i,
  /^invoice$/i,
  /^bill\s*of\s*supply$/i,
  /^cash\s*memo$/i,
  /^receipt$/i,
  /^payment\s*receipt$/i,
  /^order\s*summary$/i,
  /^gstin/i,
  /^gst\s*no/i,
  /^cin[:\s]/i,
  /^fssai/i,
  /^phone|^ph[:\s.]|^tel[:\s.]|^mob[:\s.]/i,
  /^date[:\s]|^time[:\s]|^bill\s*no|^inv\s*no|^receipt\s*no/i,
  /^welcome\s+to/i,
  /^paid\s+successfully/i,
  /^transaction\s+successful/i,
  /^[0-9\s\-/:.,₹$*#_=]+$/,
];

const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', sept: '09', oct: '10', nov: '11', dec: '12',
};

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function cleanMerchantLine(line) {
  return line
    .replace(/^[^a-zA-Z0-9]+/, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\b(pvt\.?\s*ltd\.?|private\s*limited|llp)\b/gi, '')
    .trim()
    .slice(0, 60);
}

function extractNumbersFromLine(line) {
  const matches = [];
  // Match numbers like 1,450.50 or 450.00 or 1250
  const regex = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi;
  let m;
  while ((m = regex.exec(line)) !== null) {
    const raw = m[1].replace(/,/g, '');
    const val = Number(raw);
    if (!Number.isFinite(val) || val <= 0 || val > 1000000) continue;
    // Skip obvious years / 6-digit Indian PIN codes / 10-digit phone numbers unless decimals present
    const hasDecimal = raw.includes('.');
    if (!hasDecimal && raw.length >= 6) continue;
    if (!hasDecimal && val >= 2020 && val <= 2035 && /\b(202\d|203\d)\b/.test(line) && !/(total|amount|paid|payable|inr|rs|₹)/i.test(line)) {
      continue;
    }
    matches.push({ value: Math.round(val * 100) / 100, hasDecimal, index: m.index });
  }
  return matches;
}

export function extractTotalAmount(ocrText) {
  const lines = String(ocrText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Tier 1: High-confidence total labels
  const highPriority = [
    /\bgrand\s*total\b/i,
    /\bnet\s*payable\b/i,
    /\btotal\s*payable\b/i,
    /\bamount\s*payable\b/i,
    /\bamount\s*paid\b/i,
    /\bnet\s*amount\b/i,
    /\bbill\s*total\b/i,
    /\bfinal\s*total\b/i,
    /\bto\s*pay\b/i,
    /\bpaid\s*to\b/i,
    /\btotal\s*amount\b/i,
    /\btotal\s*\(?(?:₹|rs\.?|inr)\)?/i,
  ];

  // Tier 2: Generic "Total" (excluding subtotal / total items / total qty / total savings / total tax)
  const mediumPriority = [/\btotal\b/i, /\bamount\b/i, /\bpaid\b/i];
  const excludeTotalLine = /\b(sub\s*total|subtotal|qty|quantity|items?|tax|gst|cgst|sgst|discount|sav(?:ed|ings)|round\s*off|tender|change)\b/i;

  const findByPatterns = (patterns, applyExclude) => {
    // Search bottom-to-top because receipt grand totals appear near the bottom
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (applyExclude && excludeTotalLine.test(line)) continue;
      if (patterns.some((re) => re.test(line))) {
        const nums = extractNumbersFromLine(line);
        if (nums.length > 0) {
          return nums[nums.length - 1].value;
        }
        // Check immediately next line if total label and value are split across lines
        if (i + 1 < lines.length) {
          const nextNums = extractNumbersFromLine(lines[i + 1]);
          if (nextNums.length > 0) {
            return nextNums[nextNums.length - 1].value;
          }
        }
      }
    }
    return null;
  };

  const t1 = findByPatterns(highPriority, false);
  if (t1 !== null) return { amount: t1, confidence: 'high' };

  const t2 = findByPatterns(mediumPriority, true);
  if (t2 !== null) return { amount: t2, confidence: 'medium' };

  // Tier 3: Explicit currency-prefixed number (₹450 or Rs. 450.00)
  let bestCurrency = null;
  for (const line of lines) {
    const m = line.match(/(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i);
    if (m) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0 && val <= 500000) {
        if (bestCurrency === null || val > bestCurrency) bestCurrency = Math.round(val * 100) / 100;
      }
    }
  }
  if (bestCurrency !== null) return { amount: bestCurrency, confidence: 'medium' };

  // Tier 4: Largest decimal price on receipt
  let bestDecimal = null;
  for (const line of lines) {
    for (const n of extractNumbersFromLine(line)) {
      if (n.hasDecimal && n.value > 0 && n.value <= 200000) {
        if (bestDecimal === null || n.value > bestDecimal) bestDecimal = n.value;
      }
    }
  }
  if (bestDecimal !== null) return { amount: bestDecimal, confidence: 'low' };

  return { amount: null, confidence: 'low' };
}

export function extractReceiptDate(ocrText) {
  const text = String(ocrText || '');
  // YYYY-MM-DD
  const isoMatch = text.match(/\b(202[0-9])[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12][0-9]|3[01])\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/\b(0?[1-9]|[12][0-9]|3[01])[-/.](0?[1-9]|1[0-2])[-/.](202[0-9]|[2-3][0-9])\b/);
  if (dmyMatch) {
    const year = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${year}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  // DD Mon YYYY (e.g., 27 Dec 2026)
  const monMatch = text.match(/\b(0?[1-9]|[12][0-9]|3[01])[\s,-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s,-]+(202[0-9])\b/i);
  if (monMatch) {
    const mm = MONTHS[monMatch[2].toLowerCase()];
    if (mm) return `${monMatch[3]}-${mm}-${monMatch[1].padStart(2, '0')}`;
  }
  return todayIsoDate();
}

export function determineCategory(combinedText, customCategories = []) {
  const lower = String(combinedText || '').toLowerCase();

  // 1. Check custom flat categories first if explicitly mentioned in receipt text
  for (const custom of customCategories) {
    const clean = String(custom || '').trim();
    if (clean.length >= 3 && lower.includes(clean.toLowerCase())) {
      return clean;
    }
  }

  // 2. Check known Indian merchant directory
  for (const merchant of KNOWN_MERCHANTS) {
    if (merchant.patterns.some((p) => lower.includes(p))) {
      return merchant.category;
    }
  }

  // 3. Score each default category by keyword hits
  let bestCat = 'Groceries';
  let bestScore = 0;

  for (const [category, words] of Object.entries(CATEGORY_KEYWORDS)) {
    let score = 0;
    for (const w of words) {
      if (lower.includes(w)) {
        score += w.includes(' ') ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = category;
    }
  }

  return bestScore > 0 ? bestCat : 'Groceries';
}

export function extractMerchantName(ocrText, fileName = '') {
  const combined = `${ocrText || ''}\n${fileName || ''}`.toLowerCase();

  // 1. Known merchant match
  for (const merchant of KNOWN_MERCHANTS) {
    if (merchant.patterns.some((p) => combined.includes(p))) {
      return merchant.name;
    }
  }

  // 2. Look for "Paid to <Merchant>" (UPI screenshots like GPay/PhonePe/Paytm)
  const paidToMatch = String(ocrText || '').match(/(?:paid\s+to|to)\s+([A-Za-z][A-Za-z0-9 &'.-]{2,40})/i);
  if (paidToMatch && !/^(pay|upi|bank|self)$/i.test(paidToMatch[1].trim())) {
    return cleanMerchantLine(paidToMatch[1]);
  }

  // 3. First clean header line of the receipt
  const lines = String(ocrText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && l.length <= 65);

  for (const line of lines.slice(0, 8)) {
    if (NOISE_HEADER_PATTERNS.some((re) => re.test(line))) continue;
    // Must contain at least 3 alphabetic characters
    if ((line.match(/[a-zA-Z]/g) || []).length < 3) continue;
    const cleaned = cleanMerchantLine(line);
    if (cleaned.length >= 3) return cleaned;
  }

  return '';
}

export function parseReceiptText(ocrText, fileName = '', customCategories = []) {
  const combined = `${ocrText || ''}\n${fileName || ''}`;
  const merchant = extractMerchantName(ocrText, fileName);
  const { amount, confidence: amountConfidence } = extractTotalAmount(ocrText);
  const category = determineCategory(combined, customCategories);
  const date = extractReceiptDate(ocrText);

  const hasText = String(ocrText || '').trim().length >= 8;
  let confidence = 'low';
  if (merchant && amount !== null) {
    confidence = amountConfidence === 'high' ? 'high' : 'medium';
  } else if (merchant || amount !== null) {
    confidence = 'medium';
  }

  return {
    title: merchant || (hasText ? `${category} Bill` : ''),
    totalInr: amount,
    date,
    category,
    confidence,
    hasOcrText: hasText,
  };
}
