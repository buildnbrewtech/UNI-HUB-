const fullInrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/**
 * Compact Indian real-estate price display (₹28,000/mo, ₹92.5 Lakh, ₹1.45 Cr).
 */
export function formatPrice(price, listingType) {
  const amount = Number(price) || 0;
  if (listingType === 'rent') {
    return `${fullInrFormatter.format(amount)}/mo`;
  }
  if (amount >= 10_000_000) {
    const cr = (amount / 10_000_000).toFixed(2).replace(/\.?0+$/, '');
    return `₹${cr} Cr`;
  }
  if (amount >= 100_000) {
    const lakh = (amount / 100_000).toFixed(2).replace(/\.?0+$/, '');
    return `₹${lakh} Lakh`;
  }
  return fullInrFormatter.format(amount);
}

/**
 * Full en-IN rupee notation for secondary sub-labels & receipts (e.g. ₹92,50,000).
 */
export function formatFullInr(price, listingType) {
  const value = fullInrFormatter.format(Number(price) || 0);
  return listingType === 'rent' ? `${value} per month` : value;
}
