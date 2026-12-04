// Intentionally naive rewrite for differential-testing demonstrations.
function port(input) {
  const rates = { US: 4.5, CA: 7.25, MX: 7.25 };
  const base = rates[input.region.trim()] ?? 15;
  const weight = input.weightKg;
  const raw = weight > 20
    ? base * 20 + (weight - 20) * base * 0.75
    : base * weight;
  return { charge: Math.round(raw * 100) / 100 };
}
