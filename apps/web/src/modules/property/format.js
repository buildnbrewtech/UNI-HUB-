const formatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatPrice(price, listingType) {
  const value = formatter.format(Number(price) || 0);
  return listingType === 'rent' ? `${value}/month` : value;
}
