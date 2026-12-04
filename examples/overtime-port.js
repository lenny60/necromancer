// Intentionally naive rewrite for differential-testing demonstrations.
function port(input) {
  const regularHours = Math.min(input.hoursWorked, 40);
  const overtimeHours = Math.max(input.hoursWorked - 40, 0);
  const regularPay = Number((regularHours * input.hourlyRate).toFixed(2));
  const overtimePay = Number((overtimeHours * input.hourlyRate * 1.5).toFixed(2));
  const grossPay = regularPay + overtimePay;
  return { regularPay, overtimePay, grossPay };
}
