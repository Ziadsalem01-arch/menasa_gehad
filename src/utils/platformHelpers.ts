export function normalizeDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, '')
    .trim();
}

export function isValidEgyptianPhone(phone: string): boolean {
  return /^[0-9]{11}$/.test(normalizeDigits(phone));
}

export function extractFriendlyError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (!raw) return fallback;

  let parsedError = raw;
  try {
    const obj = JSON.parse(raw) as { error?: string; message?: string };
    if (obj && typeof obj.error === 'string' && obj.error) {
      parsedError = obj.error;
    } else if (obj && typeof obj.message === 'string' && obj.message) {
      parsedError = obj.message;
    }
  } catch {
    // Plain string error
  }

  const lower = parsedError.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'تعذر الاتصال بالخادم المحلي. تأكد من تشغيل المنصة وأعد المحاولة.';
  }
  return parsedError.startsWith('{') ? fallback : parsedError;
}
