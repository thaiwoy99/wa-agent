const YES_WORDS = new Set([
  "yes",
  "yes please",
  "yes o",
  "yeah",
  "yep",
  "ok",
  "okay",
  "confirm",
  "confirmed",
  "yes confirm",
  "go ahead",
  "sure",
]);

export function isConfirmation(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return YES_WORDS.has(cleaned);
}