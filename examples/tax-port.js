// Intentionally naive rewrite for differential-testing demonstrations.
function port(input) {
  let rate = input.income > 100000 ? 0.32
    : input.income > 50000 ? 0.22
    : input.income > 20000 ? 0.12
    : 0.05;
  if (input.filingCode === 'J') rate -= 0.02;
  const taxAmount = Math.round(input.income * rate * 100) / 100;
  const netIncome = input.income - taxAmount;
  return { taxAmount, netIncome };
}
