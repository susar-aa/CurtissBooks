import type Database from 'better-sqlite3';
import { Migration } from './001_initial_settings';

export const migration025: Migration = {
  id: 25,
  name: '025_seed_missing_chart_of_accounts',
  up: (db: Database.Database) => {
    // 1. Performance and Query Indexes for Chart of Accounts
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_coa_code ON chart_of_accounts(account_code);
      CREATE INDEX IF NOT EXISTS idx_coa_type_active ON chart_of_accounts(account_type, is_active);
    `);

    // 2. Standard Institutional Chart of Accounts (COA) Seeding
    const insertCoa = db.prepare(`
      INSERT OR IGNORE INTO chart_of_accounts (id, account_code, account_name_en, account_name_si, account_type, is_system, is_active)
      VALUES (?, ?, ?, ?, ?, 1, 1)
    `);

    insertCoa.run(1, '1010', 'Cash in Hand (Main Cashier)', 'අතැති මුදල් (ප්‍රධාන මුදල් අයකැමි)', 'asset');
    insertCoa.run(2, '1020', 'Petty Cash Impress', 'සුළු මුදල් ප්‍රතිපාදන', 'asset');
    insertCoa.run(3, '1030', 'Bank Operational Accounts', 'බැංකු මෙහෙයුම් ගිණුම්', 'asset');
    insertCoa.run(4, '2010', 'Accounts Payable & Commitments', 'ගෙවිය යුතු බැඳීම් සහ ගිණුම්', 'liability');
    insertCoa.run(5, '3010', 'School Capital & Accumulated Fund', 'පාසල් සංවර්ධන හා සමුච්චිත අරමුදල', 'equity');
    insertCoa.run(6, '3020', 'Government Grants Reserve', 'රජයේ ප්‍රතිපාදන සංචිතය', 'equity');
    insertCoa.run(7, '3030', 'Donations & Sponsorships Reserve', 'පරිත්‍යාග සහ අනුග්‍රාහක සංචිතය', 'equity');
    insertCoa.run(8, '4010', 'Government Grants & Allocation Income', 'රජයේ ප්‍රදාන සහ ප්‍රතිපාදන ආදායම', 'income');
    insertCoa.run(9, '4020', 'Provincial Council Funding', 'පළාත් සභා ප්‍රතිපාදන ආදායම', 'income');
    insertCoa.run(10, '4030', 'General Donations & Contributions', 'පොදු පරිත්‍යාග සහ දායකත්වයන්', 'income');
    insertCoa.run(11, '4040', 'School Facilities & Development Fees', 'පාසල් පහසුකම් හා සේවා ගාස්තු', 'income');
    insertCoa.run(12, '5010', 'Educational & Academic Supplies', 'අධ්‍යාපනික හා විෂය සමගාමී ද්‍රව්‍ය', 'expense');
    insertCoa.run(13, '5020', 'Infrastructure & Repairs Maintenance', 'යටිතල පහසුකම් සහ නඩත්තු වියදම්', 'expense');
    insertCoa.run(14, '5030', 'Utilities (Electricity & Water)', 'උපයෝගිතා (විදුලිය සහ ජලය)', 'expense');
    insertCoa.run(15, '5040', 'Student Welfare, Sports & First Aid', 'සිසු සුබසාධන, ක්‍රීඩා සහ ප්‍රථමාධාර', 'expense');
    insertCoa.run(16, '5050', 'Administration & Office Stationeries', 'පරිපාලන සහ කාර්යාල ලිපිද්‍රව්‍ය', 'expense');
  },
};
