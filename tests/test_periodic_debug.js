const Database = require('better-sqlite3');
const userDb = new Database('C:/Users/Susara Senaratne/AppData/Roaming/curtissbooks/data/curtissbooks.db');

const financialYearId = 1;
const startDate = '2027-09-01';
const endDate = '2027-12-31';

const fy = userDb.prepare('SELECT id, year_name, start_date, end_date FROM financial_years WHERE id = ?').get(financialYearId);
console.log('FY:', fy);

const isFirstPeriod = startDate <= fy.start_date;

// Query subcategories with allocations
const budgetCategories = userDb.prepare(`
  SELECT bc.id, bc.category_code,
         COALESCE(bc.name_si, bc.name, bc.name_en) as label_si,
         COALESCE(bc.name, bc.name_en) as label_en,
         bc.parent_id,
         p.category_code as parent_code,
         p.name_en as parent_name_en,
         COALESCE(fa.allocated_amount_cents, 0) as allocated_amount_cents
  FROM budget_categories bc
  LEFT JOIN budget_categories p ON bc.parent_id = p.id
  LEFT JOIN financial_year_budget_allocations fa ON bc.id = fa.category_id AND fa.financial_year_id = ?
  LEFT JOIN (
    SELECT e.category_id, COUNT(*) as tx_count
    FROM expenses e
    WHERE e.financial_year_id = ?
      AND e.status IN ('approved', 'paid')
    GROUP BY e.category_id
  ) active_tx ON bc.id = active_tx.category_id
  WHERE (fa.id IS NOT NULL OR active_tx.tx_count > 0)
    AND bc.parent_id IS NOT NULL
  ORDER BY COALESCE(p.category_code, '') ASC, COALESCE(bc.category_code, '') ASC, bc.id ASC
`).all(financialYearId, financialYearId);

console.log('\nSubcategories found:', budgetCategories.length);

const rows = [];
let totalAlloc = 0;
let totalPrior = 0;
let totalCurr = 0;

for (const cat of budgetCategories) {
  const allocCents = Number(cat.allocated_amount_cents || 0);

  // Prior expenses
  let priorCents = 0;
  if (!isFirstPeriod) {
    const priorRes = userDb.prepare(`
      SELECT COALESCE(SUM(amount_cents), 0) as prior_sum
      FROM expenses
      WHERE category_id = ?
        AND financial_year_id = ?
        AND status IN ('approved', 'paid')
        AND expense_date < ?
    `).get(cat.id, financialYearId, startDate);
    priorCents = Number(priorRes.prior_sum || 0);
  }

  // Current period expenses
  let currCents = 0;
  if (isFirstPeriod) {
    const currRes = userDb.prepare(`
      SELECT COALESCE(SUM(amount_cents), 0) as curr_sum
      FROM expenses
      WHERE category_id = ?
        AND financial_year_id = ?
        AND status IN ('approved', 'paid')
        AND expense_date <= ?
    `).get(cat.id, financialYearId, endDate);
    currCents = Number(currRes.curr_sum || 0);
  } else {
    const currRes = userDb.prepare(`
      SELECT COALESCE(SUM(amount_cents), 0) as curr_sum
      FROM expenses
      WHERE category_id = ?
        AND financial_year_id = ?
        AND status IN ('approved', 'paid')
        AND expense_date >= ?
        AND expense_date <= ?
    `).get(cat.id, financialYearId, startDate, endDate);
    currCents = Number(currRes.curr_sum || 0);
  }

  const totalCumulativeCents = priorCents + currCents;
  totalAlloc += allocCents;
  totalPrior += priorCents;
  totalCurr += currCents;

  rows.push({
    display_title: `${cat.category_code} ${cat.label_si || cat.label_en}`,
    category_code: cat.category_code,
    allocated: allocCents / 100,
    prior: priorCents / 100,
    current: currCents / 100,
    total: totalCumulativeCents / 100,
  });
}

console.log('Result rows:');
console.table(rows);
console.log('Totals:', {
  allocated: totalAlloc / 100,
  prior: totalPrior / 100,
  current: totalCurr / 100,
  grand_total: (totalPrior + totalCurr) / 100,
});
