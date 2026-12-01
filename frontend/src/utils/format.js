export function formatCurrency(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  return new Date(isoString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  return new Date(isoString).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const FALLBACK_PRODUCT_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450">
      <rect width="600" height="450" fill="#EEF2FF"/>
      <rect x="230" y="150" width="140" height="140" rx="24" fill="#5146E5" opacity="0.16"/>
      <path d="M265 215h70l-12 45h-46z" fill="#5146E5" opacity="0.7"/>
      <circle cx="300" cy="192" r="14" fill="#5146E5" opacity="0.7"/>
      <text x="300" y="330" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#5146E5">Smart Store Product</text>
    </svg>`
  );
