// Intentionally naive rewrite for differential-testing demonstrations.
function port(input) {
  const remainingStock = input.startingStock - input.unitsSold;
  const reorderQuantity = remainingStock < 100 ? 500 - remainingStock : 0;
  return { remainingStock, reorderQuantity };
}
