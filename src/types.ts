// Types mirror supabase/migrations/001_init.sql, 002_phase2.sql and 004_bill_connect.sql.
export type Lang = 'ur' | 'en';
export type Method = 'cash' | 'jazzcash' | 'easypaisa' | 'bank' | 'other';

export interface Profile {
  id: string;
  full_name: string;
  phone: string;
  language: Lang;
  currency: string;
  opening_balance: number;
  avatar_url: string | null;
  created_at: string;
}

export interface Committee {
  id: string;
  owner_id: string;
  name: string;
  monthly_amount: number;
  start_date: string;
  total_months: number;
  status: 'active' | 'completed' | 'paused';
  notes: string;
  created_at: string;
}

export interface CommitteeMember {
  id: string;
  owner_id: string;
  committee_id: string;
  name: string;
  phone: string;
  photo_url: string | null; // storage path in "photos" bucket, e.g. "<uid>/members/x.jpg"
  turn_number: number | null;
  joined_date: string;
  status: 'active' | 'left' | 'completed';
  created_at: string;
}

export interface CommitteePayment {
  id: string;
  owner_id: string;
  committee_id: string;
  member_id: string;
  amount: number;
  month_key: string; // YYYY-MM
  paid_date: string;
  method: Method;
  notes: string;
  created_at: string;
}

export interface CommitteeDraw {
  id: string;
  owner_id: string;
  committee_id: string;
  member_id: string;
  draw_date: string;
  month_key: string;
  method: 'manual' | 'automatic';
  amount: number;
  created_at: string;
}

export interface Customer {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  photo_url: string | null;
  address: string;
  notes: string;
  created_at: string;
}

export interface UdhaarTransaction {
  id: string;
  owner_id: string;
  customer_id: string;
  type: 'given' | 'received';
  amount: number;
  txn_date: string;
  due_date: string | null;
  method: Method;
  notes: string;
  invoice_id: string | null; // 004: set when this is a bill balance
  created_at: string;
}

export interface CashbookEntry {
  id: string;
  owner_id: string;
  entry_date: string;
  type: 'cash_in' | 'cash_out';
  category: string;
  description: string;
  amount: number;
  method: Method;
  invoice_id: string | null; // 004: set when this cash came from a bill
  created_at: string;
}

export interface Expense {
  id: string;
  owner_id: string;
  expense_date: string;
  scope: 'personal' | 'business';
  category: string;
  description: string;
  amount: number;
  method: Method;
  created_at: string;
}

export interface Reminder {
  id: string;
  owner_id: string;
  title: string;
  reminder_type: 'payment' | 'committee' | 'udhaar' | 'custom';
  due_date: string;
  amount: number | null;
  related_name: string;
  notes: string;
  status: 'pending' | 'done';
  created_at: string;
}

export type Page =
  | 'dashboard' | 'committees' | 'udhaar' | 'cashbook'
  | 'expenses' | 'reminders' | 'settings'
  | 'shop' | 'stock' | 'invoices' | 'slip' | 'loans' | 'rent' | 'bills' | 'crm'
  | 'urduDesigner';

export interface ReceiptData {
  title: string;
  lines: { label: string; value: string }[];
  amount: string;
  footer?: string;
  phone?: string;
  shareText: string;
}

// ---- Phase 2 (002_phase2.sql) ----

export interface Shop {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  created_at: string;
}

export interface ShopSale {
  id: string;
  owner_id: string;
  shop_id: string;
  sale_date: string;
  amount: number;
  method: Method;
  notes: string;
  invoice_id: string | null; // 004: set when the sale came from a bill
  profit: number; // 004: profit snapshot from the bill
  created_at: string;
}

export interface Product {
  id: string;
  owner_id: string;
  name: string;
  sku: string;
  category: string;
  purchase_price: number;
  sale_price: number;
  stock_qty: number;
  low_stock_alert: number;
  unit: string;
  photo_url: string | null;
  barcode: string | null; // 005: printed label code, unique per owner
  created_at: string;
}

export interface StockMovement {
  id: string;
  owner_id: string;
  product_id: string;
  type: 'in' | 'out';
  qty: number;
  movement_date: string;
  notes: string;
  invoice_id: string | null; // 004: set when stock left through a bill
  created_at: string;
}

export type BillMethod = 'cash' | 'jazzcash' | 'easypaisa' | 'bank' | 'udhaar';

export interface Invoice {
  id: string;
  owner_id: string;
  customer_name: string;
  phone: string;
  invoice_date: string;
  due_date: string | null;
  status: 'draft' | 'paid' | 'unpaid' | 'overdue';
  discount: number;
  tax_percent: number;
  notes: string;
  // 004_bill_connect. payment_method is null on old (legacy) invoices that
  // were never connected to stock/udhaar/cash book.
  customer_id: string | null;
  shop_id: string | null;
  amount_paid: number;
  amount_received: number;
  payment_method: BillMethod | null;
  total_amount: number;
  profit_amount: number;
  created_at: string;
}

export interface InvoiceItem {
  id: string;
  owner_id: string;
  invoice_id: string;
  description: string;
  qty: number;
  unit_price: number;
  product_id: string | null; // 004: set when picked from stock
  purchase_price: number; // 004: purchase-price snapshot at bill time
  created_at: string;
}

export interface Loan {
  id: string;
  owner_id: string;
  person_name: string;
  phone: string;
  direction: 'taken' | 'given';
  principal: number;
  start_date: string;
  installment_amount: number;
  total_installments: number;
  due_day: number;
  status: 'active' | 'completed';
  notes: string;
  created_at: string;
}

export interface LoanPayment {
  id: string;
  owner_id: string;
  loan_id: string;
  amount: number;
  paid_date: string;
  method: Method;
  notes: string;
  created_at: string;
}

export interface Rent {
  id: string;
  owner_id: string;
  tenant_name: string;
  phone: string;
  property_name: string;
  address: string;
  monthly_rent: number;
  due_day: number;
  start_date: string;
  status: 'active' | 'vacated';
  notes: string;
  created_at: string;
}

export interface RentPayment {
  id: string;
  owner_id: string;
  rent_id: string;
  month_key: string; // YYYY-MM
  amount: number;
  paid_date: string;
  method: Method;
  notes: string;
  created_at: string;
}

export interface BillEntry {
  id: string;
  owner_id: string;
  bill_type: 'electricity' | 'gas' | 'water' | 'internet' | 'mobile' | 'other';
  provider: string;
  consumer_name: string;
  consumer_number: string;
  bill_amount: number;
  commission: number;
  entry_date: string;
  status: 'pending' | 'paid';
  notes: string;
  created_at: string;
}

export interface CrmContact {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  email: string;
  company: string;
  category: 'customer' | 'supplier' | 'lead' | 'other';
  address: string;
  notes: string;
  photo_url: string | null;
  created_at: string;
}

export interface CrmFollowup {
  id: string;
  owner_id: string;
  contact_id: string;
  followup_date: string;
  note: string;
  status: 'pending' | 'done';
  created_at: string;
}
