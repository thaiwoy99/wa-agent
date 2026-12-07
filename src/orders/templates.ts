import { formatNaira } from "../utils/money";

type Language = "en" | "pcm";

type OrderForMessage = {
  totalKobo: number;
  items: {
    quantity: number;
    unitPriceKobo: number;
    product: { name: string };
  }[];
};

type PaymentAccount = {
  bankName: string;
  accountNumber: string;
  accountName: string;
};

type BankDetails = {
  name: string;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountName: string | null;
};

function itemLines(order: OrderForMessage): string {
  return order.items
    .map(
      (item) =>
        `• ${item.quantity} x ${item.product.name}: ${formatNaira(item.unitPriceKobo * item.quantity)}`,
    )
    .join("\n");
}

export function draftSummaryMessage(order: OrderForMessage, language: Language): string {
  const lines = itemLines(order);
  const total = formatNaira(order.totalKobo);

  if (language === "pcm") {
    return `*Your order:*\n${lines}\n*Total: ${total}*\n\nReply *YES* make we confirm am.`;
  }

  return `*Your order:*\n${lines}\n*Total: ${total}*\n\nReply *YES* to confirm.`;
}

export function orderConfirmedMessage(
  order: OrderForMessage,
  vendor: BankDetails,
  language: Language,
): string {
  const lines = itemLines(order);
  const total = formatNaira(order.totalKobo);
  const hasBank = vendor.bankName && vendor.bankAccountNumber && vendor.bankAccountName;

  if (language === "pcm") {
    const payment = hasBank
      ? `Abeg send *${total}* go:\n${vendor.bankName}\n${vendor.bankAccountNumber}\n${vendor.bankAccountName}`
      : `${vendor.name} go send you how to pay soon.`;
    return `✅ *We don confirm your order!*\n${lines}\n*Total: ${total}*\n\n${payment}`;
  }

  const payment = hasBank
    ? `Please transfer *${total}* to:\n${vendor.bankName}\n${vendor.bankAccountNumber}\n${vendor.bankAccountName}`
    : `${vendor.name} will send you payment details shortly.`;
  return `✅ *Order confirmed!*\n${lines}\n*Total: ${total}*\n\n${payment}`;
}

export function orderConfirmedWithAccountMessage(
  order: OrderForMessage,
  account: PaymentAccount,
  minutes: number,
  language: Language,
): string {
  const lines = itemLines(order);
  const total = formatNaira(order.totalKobo);
  const accountLines = `${account.bankName}\n${account.accountNumber}\n${account.accountName}`;

  if (language === "pcm") {
    return (
      `✅ *We don confirm your order!*\n${lines}\n*Total: ${total}*\n\n` +
      `Abeg send *exactly ${total}* go:\n${accountLines}\n\n` +
      `⏰ This account na only for this order. E go work for ${minutes} minutes.\n` +
      `We go message you once your money land.`
    );
  }

  return (
    `✅ *Order confirmed!*\n${lines}\n*Total: ${total}*\n\n` +
    `Please transfer *exactly ${total}* to:\n${accountLines}\n\n` +
    `⏰ This account is only for this order and works for ${minutes} minutes.\n` +
    `We'll message you as soon as your payment arrives.`
  );
}


export function paymentReceivedMessage(
  order: OrderForMessage,
  vendorName: string,
  language: Language,
): string {
  const lines = itemLines(order);
  const total = formatNaira(order.totalKobo);

  if (language === "pcm") {
    return `✅ *We don receive your money!*\nWe don collect ${total} for:\n${lines}\n\n${vendorName} don dey prepare your order.`;
  }

  return `✅ *Payment received!*\nWe got ${total} for:\n${lines}\n\n${vendorName} is now preparing your order.`;
}