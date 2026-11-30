const assert = require('assert');
const path = require('path');
const fs = require('fs');

const testDbDir = path.join(__dirname, '.test_tmp_periodic');
const testDbPath = path.join(testDbDir, 'test_periodic.db');

if (fs.existsSync(testDbDir)) {
  fs.rmSync(testDbDir, { recursive: true, force: true });
}
fs.mkdirSync(testDbDir, { recursive: true });

const { initDatabase, getDatabase } = require('../dist/main/db/index.js');
initDatabase(testDbPath);
const db = getDatabase();

const { FinancialService } = require('../dist/main/services/financialService.js');

console.log('================================================================');
console.log('--- RUNNING PERIODIC STATEMENT ACCURACY TEST SUITE ---');
console.log('================================================================');

// 1. Setup Financial Year 2027
db.prepare('UPDATE financial_years SET is_current = 0').run();
const fyRes = db.prepare(`
  INSERT INTO financial_years (year_name, start_date, end_date, is_current, status)
  VALUES ('FY-2027', '2027-01-01', '2027-12-31', 1, 'open')
`).run();
const fyId = Number(fyRes.lastInsertRowid);

// 2. Setup Category Hierarchy (3 Parents, 6 Subcategories matching user setup)
const p1 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('Rex 01', 'Exp Cat 1', 'Exp Cat 1', 'Exp Cat 1', NULL)").run().lastInsertRowid;
const p2 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('Rex 02', 'Exp Cat 2', 'Exp Cat 2', 'Exp Cat 2', NULL)").run().lastInsertRowid;
const p3 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('Rex 03', 'Exp Cat 3', 'Exp Cat 3', 'Exp Cat 3', NULL)").run().lastInsertRowid;

const c1 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('1.1', 'Exp Cat 1.1', 'Exp Cat 1.1', 'Exp Cat 1.1', ?)").run(p1).lastInsertRowid;
const c2 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('1.2', 'Exp Cat 1.2', 'Exp Cat 1.2', 'Exp Cat 1.2', ?)").run(p1).lastInsertRowid;
const c3 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('1.3', 'Exp Cat 1.3', 'Exp Cat 1.3', 'Exp Cat 1.3', ?)").run(p1).lastInsertRowid;
const c4 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('1.4', 'Exp Cat 2.1', 'Exp Cat 2.1', 'Exp Cat 2.1', ?)").run(p2).lastInsertRowid;
const c5 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('1.5', 'Exp Cat 3.1', 'Exp Cat 3.1', 'Exp Cat 3.1', ?)").run(p3).lastInsertRowid;
const c6 = db.prepare("INSERT INTO budget_categories (category_code, name, name_si, name_en, parent_id) VALUES ('3.2', 'Exp Cat 3.2', 'Exp Cat 3.2', 'Exp Cat 3.2', ?)").run(p3).lastInsertRowid;

// Allocations on Subcategories
const insertAlloc = db.prepare("INSERT INTO financial_year_budget_allocations (financial_year_id, category_id, allocated_amount_cents) VALUES (?, ?, ?)");
insertAlloc.run(fyId, p1, 0);
insertAlloc.run(fyId, p2, 0);
insertAlloc.run(fyId, p3, 0);
insertAlloc.run(fyId, c1, 2500000); // 25,000.00
insertAlloc.run(fyId, c2, 1500000); // 15,000.00
insertAlloc.run(fyId, c3, 2600000); // 26,000.00
insertAlloc.run(fyId, c4, 1400000); // 14,000.00
insertAlloc.run(fyId, c5, 5000000); // 50,000.00
insertAlloc.run(fyId, c6, 2500000); // 25,000.00

// Record Expense in FY-2027 (Date 2026-11-28, Rs. 5,000.00 under subcategory 1.1)
db.prepare(`
  INSERT INTO expenses (voucher_no, expense_date, category_id, payment_method, amount_cents, payee, description, status, financial_year_id)
  VALUES ('V-001', '2026-11-28', ?, 'cash', 500000, 'Test Payee', 'Test Expense', 'paid', ?)
`).run(c1, fyId);

console.log('[TEST 1] Verifying Periodic Statement aggregates to Main Categories (3rd Period)...');
const repP3 = FinancialService.getPeriodicStatementReport({
  financialYearId: fyId,
  periodType: '3rd',
  startDate: '2027-09-01',
  endDate: '2027-12-31',
});

assert.strictEqual(repP3.recurrent_expense_rows.length, 3, 'Must show exactly 3 Main Categories');
assert.strictEqual(repP3.capital_expense_rows.length, 0, 'Should have 0 capital categories');

const codes = repP3.recurrent_expense_rows.map(r => r.category_code);
assert.deepStrictEqual(codes, ['Rex 01', 'Rex 02', 'Rex 03'], 'Rows must be Main Categories in code order');

const row1 = repP3.recurrent_expense_rows[0];
assert.strictEqual(row1.category_code, 'Rex 01');
assert.strictEqual(row1.label_en, 'Exp Cat 1');
assert.strictEqual(row1.annual_estimate_cents, 6600000, 'Rex 01 must total 25,000 + 15,000 + 26,000 = 66,000.00');
assert.strictEqual(row1.prior_cumulative_cents, 500000, '5,000.00 from subcategory 1.1 must roll up to Rex 01');
assert.strictEqual(row1.current_period_cents, 0);
assert.strictEqual(row1.total_cumulative_cents, 500000);

const row2 = repP3.recurrent_expense_rows[1];
assert.strictEqual(row2.category_code, 'Rex 02');
assert.strictEqual(row2.annual_estimate_cents, 1400000, 'Rex 02 must total 14,000.00');

const row3 = repP3.recurrent_expense_rows[2];
assert.strictEqual(row3.category_code, 'Rex 03');
assert.strictEqual(row3.annual_estimate_cents, 7500000, 'Rex 03 must total 50,000 + 25,000 = 75,000.00');

assert.strictEqual(repP3.payment_totals.annual_allocation_cents, 15500000, 'Total budget must be Rs. 155,000.00');
assert.strictEqual(repP3.payment_totals.prior_cumulative_cents, 500000, 'Total prior spent must be Rs. 5,000.00');
assert.strictEqual(repP3.payment_totals.total_cumulative_cents, 500000, 'Total cumulative spent must be Rs. 5,000.00');
console.log('✓ Main categories roll-up accurate and verified.');

console.log('[TEST 2] Verifying Periodic Statement aggregates in 1st Period...');
const repP1 = FinancialService.getPeriodicStatementReport({
  financialYearId: fyId,
  periodType: '1st',
  startDate: '2027-01-01',
  endDate: '2027-04-30',
});

const p1row1 = repP1.recurrent_expense_rows[0];
assert.strictEqual(p1row1.prior_cumulative_cents, 0, 'Prior period in 1st period must be 0');
assert.strictEqual(p1row1.current_period_cents, 500000, 'Current period must capture the 5,000.00 expense');
assert.strictEqual(p1row1.total_cumulative_cents, 500000);
assert.strictEqual(repP1.payment_totals.total_cumulative_cents, 500000);
console.log('✓ 1st Period accurate and verified.');

console.log('================================================================');
console.log('>>> ALL PERIODIC STATEMENT ACCURACY TESTS PASSED! <<<');
console.log('================================================================');

// Clean up
db.close();
fs.rmSync(testDbDir, { recursive: true, force: true });
