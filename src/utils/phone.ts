/**
 * Turns the ways Nigerians write phone numbers into one format: 234XXXXXXXXXX.
 * "0803 123 4567", "+234 803 123 4567", "2348031234567" and "8031234567"
 * all become "2348031234567". This is the same format WhatsApp uses.
 * Returns null if it does not look like a Nigerian number.
 */
export function normalizeNigerianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");

  let national: string;
  if (digits.startsWith("234")) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;

  if (!/^[789]\d{9}$/.test(national)) return null;
  return `234${national}`;
}
