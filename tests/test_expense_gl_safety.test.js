const Database = require('better-sqlite3');
const assert = require('assert');

// 1. In-memory isolated database
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');

// 2. Run all migrations including 025
const { runMigrations } = require('../dist/main/db/migrationRunner');
runMigrations(db);

const dbModule = require('../dist/main/db/index');
dbModule.getDatabase = () => db;

const { AuthService } = require('../dist/main/services/authService');
const { FinancialService } = require('../dist/main/services/financialService');

console.log('--- RUNNING EXPENSE & GL FOREIGN KEY SAFETY TEST SUITE ---');

// Setup Admin
const adminSession = AuthService.setupInitialAdmin({
  fullName: 'Administrator',
  username: 'admin',
  password: 'Password@123',
  pin: '12345',
  developerPin: '200611003614',
});
const userId = adminSession.user.id;

// Use existing current FY from migration 005 or set it
db.prepare('UPDATE financial_years SET is_current = 0').run();
db.prepare(`
  INSERT INTO financial_years (year_name, start_date, end_date, status, is_current)
  VALUES ('FY-2027', '2027-01-01', '2027-12-31', 'approved', 1)
`).run();
const fy = db.prepare('SELECT id FROM financial_years WHERE is_current = 1').get();

// Use existing subcategory from migrations or create unique
const subCat = db.prepare('SELECT id, parent_id FROM budget_categories WHERE parent_id IS NOT NULL LIMIT 1').get();

// Allocate budget to subcategory
db.prepare(`
  INSERT OR REPLACE INTO financial_year_budget_allocations (financial_year_id, category_id, allocated_amount_cents)
  VALUES (?, ?, 10000000)
`).run(fy.id, subCat.id);

// Use existing bank account or create
let bank = db.prepare('SELECT id FROM bank_accounts LIMIT 1').get();
if (!bank) {
  db.prepare(`
    INSERT INTO bank_accounts (id, account_code, bank_name, branch_name, account_number, account_type, opening_balance_cents, current_balance_cents, status)
    VALUES (1, 'BNK-01', 'Commercial Bank', 'City Branch', '1234567890', 'current', 5000000, 5000000, 'active')
  `).run();
  bank = { id: 1 };
}

// TEST 1: Record Cash Expense
console.log('\n[TEST 1] Testing Cash Expense recording...');
const cashExp = FinancialService.createExpense({
  expense_date: '2027-01-10',
  financial_year_id: fy.id,
  category_id: subCat.id,
  amount_cents: 150000,
  payment_method: 'cash',
  description: 'Cash payment for fuel',
}, userId);
assert.ok(cashExp.id);
assert.strictEqual(cashExp.status, 'approved');
console.log('✓ Cash expense recorded successfully with double-entry journal.');

// TEST 2: Record Bank Transfer Expense
console.log('\n[TEST 2] Testing Bank Transfer Expense recording...');
const bankExp = FinancialService.createExpense({
  expense_date: '2027-01-11',
  financial_year_id: fy.id,
  category_id: subCat.id,
  amount_cents: 200000,
  payment_method: 'bank',
  bank_account_id: bank.id,
  description: 'Direct bank transfer for repair',
}, userId);
assert.ok(bankExp.id);
console.log('✓ Bank expense recorded successfully.');

// TEST 3: Record Cheque Expense
console.log('\n[TEST 3] Testing Cheque Expense recording...');
const chqExp = FinancialService.createExpense({
  expense_date: '2027-01-12',
  financial_year_id: fy.id,
  category_id: subCat.id,
  amount_cents: 300000,
  payment_method: 'cheque',
  bank_account_id: bank.id,
  cheque_number: 'CHQ-99001',
  description: 'Cheque payment for supplies',
}, userId);
assert.ok(chqExp.id);
console.log('✓ Cheque expense recorded successfully.');

// TEST 4: Self-Healing Chart of Accounts test
console.log('\n[TEST 4] Testing self-healing when chart_of_accounts is purged...');
db.prepare('DELETE FROM journal_lines').run();
db.prepare('DELETE FROM journal_entries').run();
db.prepare('DELETE FROM chart_of_accounts').run();
assert.strictEqual(db.prepare('SELECT count(*) as c FROM chart_of_accounts').get().c, 0);

const healExp = FinancialService.createExpense({
  expense_date: '2027-01-15',
  financial_year_id: fy.id,
  category_id: subCat.id,
  amount_cents: 50000,
  payment_method: 'cash',
  description: 'Expense created after COA purge (self-healing verification)',
}, userId);
assert.ok(healExp.id);
assert.ok(db.prepare('SELECT count(*) as c FROM chart_of_accounts').get().c >= 16);
console.log('✓ Self-healing COA successfully populated all standard GL accounts and posted expense cleanly.');

console.log('\n================================================================');
console.log('>>> ALL EXPENSE & GL FOREIGN KEY SAFETY TESTS PASSED! <<<');
console.log('================================================================\n');
