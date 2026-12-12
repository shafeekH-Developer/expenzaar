// What the API says about a user. Never includes the password.

const USER_COLUMNS = [
  "id",
  "name",
  "email",
  "monthly_saving_target_paise",
  "cover_overspend_from_savings",
  "email_verified",
  "pay_type",
  "salary_range",
  "statement_day",
  "onboarded_at",
  "statement_email",
].join(", ");

// The monthly pay bands shown on the first-login screen. The stored text is the key.
const SALARY_RANGES = {
  "u15": { label: "Under ₹15,000", maxPaise: 1500000 },
  "15-30": { label: "₹15,000 to ₹30,000", maxPaise: 3000000 },
  "30-50": { label: "₹30,000 to ₹50,000", maxPaise: 5000000 },
  "50-100": { label: "₹50,000 to ₹1,00,000", maxPaise: 10000000 },
  "100+": { label: "Above ₹1,00,000", maxPaise: null },
};

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    monthlySavingTargetPaise: Number(row.monthly_saving_target_paise),
    coverOverspendFromSavings: row.cover_overspend_from_savings,
    payType: row.pay_type || null,
    salaryRange: row.salary_range || null,
    statementDay: Number(row.statement_day),
    onboarded: Boolean(row.onboarded_at),
    statementEmail: row.statement_email !== false,
  };
}

module.exports = { USER_COLUMNS, SALARY_RANGES, publicUser };