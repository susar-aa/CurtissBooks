const Database = require('better-sqlite3');
const db = new Database('C:/Users/Susara Senaratne/AppData/Roaming/curtissbooks/data/curtissbooks.db');

console.log('=== FINANCIAL YEARS ===');
console.log(db.prepare('SELECT id, year_name, start_date, end_date, is_current, status FROM financial_years').all());

console.log('\n=== EXPENSES ===');
console.log(db.prepare('SELECT id, voucher_no, expense_date, financial_year_id, category_id, amount_cents, status FROM expenses').all());

console.log('\n=== ALLOCATIONS & CATEGORIES ===');
console.log(db.prepare(`
  SELECT fa.id, fa.financial_year_id, fa.category_id, fa.allocated_amount_cents,
         bc.category_code, bc.name_en, bc.name_si, bc.parent_id
  FROM financial_year_budget_allocations fa
  JOIN budget_categories bc ON fa.category_id = bc.id
`).all());

console.log('\n=== PERIODIC STATEMENT MAPPINGS ===');
console.log(db.prepare(`
  SELECT id, financial_year_id, section, report_code, display_order, label_si, label_en, fund_category_id, budget_category_id, estimated_amount_cents
  FROM periodic_statement_mappings
`).all());
