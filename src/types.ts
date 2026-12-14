// Types mirror supabase/migrations/001_init.sql exactly.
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
  | 'expenses' | 'reminders' | 'settings';

export interface ReceiptData {
  title: string;
  lines: { label: string; value: string }[];
  amount: string;
  footer?: string;
  phone?: string;
  shareText: string;
}
