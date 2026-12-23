// Pure bill maths shared by the invoice screen and its tests.
// Mirrors the calculations inside public.save_bill (migration 004) so what
// the shopkeeper sees on screen is exactly what the database will post.

export type BillMethod = 'cash' | 'jazzcash' | 'easypaisa' | 'bank' | 'udhaar';

export interface BillLine {
  qty: number;
  unitPrice: number;
  /** Purchase-price snapshot for product lines; null/undefined = free-text line. */
  purchasePrice?: number | null;
}

export interface BillMath {
  subtotal: number;
  afterDiscount: number;
  tax: number;
  total: number;
  /** Money tendered by the customer (0 for full-udhaar bills). */
  received: number;
  /** Part of the bill actually paid now. */
  paid: number;
  /** Cash to hand back: received - paid. */
  change: number;
  /** Unpaid remainder that goes to the customer's udhaar. */
  balance: number;
  /** Discounted sale value minus product cost; free-text lines = zero profit, tax excluded. */
  profit: number;
  status: 'paid' | 'unpaid';
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeBill(input: {
  lines: BillLine[];
  discount?: number;
  taxPercent?: number;
  method: BillMethod;
  amountReceived?: number;
}): BillMath {
  const discount = Math.max(0, input.discount ?? 0);
  const taxPercent = Math.max(0, input.taxPercent ?? 0);
  const subtotal = input.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const freetextSubtotal = input.lines
    .filter((l) => l.purchasePrice == null)
    .reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const productCost = input.lines
    .filter((l) => l.purchasePrice != null)
    .reduce((s, l) => s + l.qty * (l.purchasePrice as number), 0);
  const afterDiscount = Math.max(0, subtotal - discount);
  const tax = afterDiscount * (taxPercent / 100);
  const total = round2(afterDiscount + tax);

  const received = input.method === 'udhaar' ? 0 : Math.max(0, input.amountReceived ?? 0);
  const paid = Math.min(received, total);
  const balance = round2(total - paid);
  const change = round2(received - paid);
  const profit = round2(afterDiscount - productCost - freetextSubtotal);

  return {
    subtotal, afterDiscount, tax, total, received, paid, change, balance,
    profit, status: balance <= 0 ? 'paid' : 'unpaid',
  };
}

/** Denomination quick buttons on the payment step (PKR notes). */
export const DENOMINATIONS = [10, 20, 50, 100, 500, 1000, 5000];
