import { describe, expect, test } from 'bun:test';
import { parseReceiptText } from '../../lib/receiptParser.js';

describe('PaisaVasool Receipt Parser', () => {
  test('extracts merchant, grand total, and Food and Dining from a Swiggy/restaurant bill', () => {
    const ocr = `
      TAX INVOICE
      Swiggy Instafood
      Order #928371
      Date: 27/12/2026
      1x Paneer Butter Masala   280.00
      2x Garlic Naan            120.00
      Sub Total                 400.00
      CGST 2.5%                  10.00
      SGST 2.5%                  10.00
      Grand Total             ₹ 420.00
    `;
    const parsed = parseReceiptText(ocr);
    expect(parsed.title).toBe('Swiggy');
    expect(parsed.totalInr).toBe(420);
    expect(parsed.category).toBe('Food and Dining');
    expect(parsed.date).toBe('2026-12-27');
  });

  test('extracts Petrol category and total from an IndianOil fuel receipt', () => {
    const ocr = `
      IndianOil Corporation Ltd
      Indiranagar Filling Station
      Date: 26-12-2026
      Product: XP95 Petrol
      Rate/Ltr: 102.86
      Volume: 5.00 Ltr
      Total Amount: Rs. 514.30
    `;
    const parsed = parseReceiptText(ocr);
    expect(parsed.title).toBe('IndianOil');
    expect(parsed.totalInr).toBe(514.3);
    expect(parsed.category).toBe('Petrol');
  });

  test('extracts Utilities category from a BESCOM electricity bill', () => {
    const ocr = `
      BESCOM
      Bangalore Electricity Supply Company
      Units Consumed: 245 kWh
      Net Payable: 1,890.50
    `;
    const parsed = parseReceiptText(ocr);
    expect(parsed.title).toBe('BESCOM Electricity');
    expect(parsed.totalInr).toBe(1890.5);
    expect(parsed.category).toBe('Utilities');
  });

  test('extracts Transport from an Uber receipt', () => {
    const ocr = `
      Uber Trip Receipt
      Pickup: Koramangala
      Drop: Airport
      Amount Paid ₹ 845.00
    `;
    const parsed = parseReceiptText(ocr);
    expect(parsed.title).toBe('Uber');
    expect(parsed.totalInr).toBe(845);
    expect(parsed.category).toBe('Transport');
  });

  test('extracts Health from an Apollo Pharmacy receipt', () => {
    const ocr = `
      Apollo Pharmacy
      GSTIN: 29ABCDE1234F1Z5
      Dolo 650 Tablets    34.00
      Vitamin D3          216.00
      Net Amount          250.00
    `;
    const parsed = parseReceiptText(ocr);
    expect(parsed.title).toBe('Apollo Pharmacy');
    expect(parsed.totalInr).toBe(250);
    expect(parsed.category).toBe('Health');
  });

  test('extracts Entertainment from a PVR ticket receipt', () => {
    const ocr = `
      PVR INOX Cinemas
      Screen 4 Seat G12
      2x Movie Tickets   700.00
      Total Payable      700.00
    `;
    const parsed = parseReceiptText(ocr);
    expect(parsed.title).toBe('PVR INOX');
    expect(parsed.totalInr).toBe(700);
    expect(parsed.category).toBe('Entertainment');
  });

  test('detects user-created custom flat category from receipt text', () => {
    const ocr = `
      CleanPress Dry Cleaners
      Steam Iron & Wash
      Bill Total: Rs. 360
    `;
    const parsed = parseReceiptText(ocr, '', ['Dry Cleaners', 'Pets']);
    expect(parsed.title).toBe('CleanPress Dry Cleaners');
    expect(parsed.totalInr).toBe(360);
    expect(parsed.category).toBe('Dry Cleaners');
  });
});
