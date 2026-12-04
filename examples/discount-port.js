// Intentionally naive rewrite for differential-testing demonstrations.
function port(input) {
  const rate = input.memberFlag === 'Y' ? 0.075 : 0;
  const discountAmount = Math.round(input.subtotal * rate * 100) / 100;
  const finalTotal = input.subtotal - discountAmount;
  return { discountAmount, finalTotal };
}
