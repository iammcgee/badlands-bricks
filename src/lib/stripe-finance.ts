import type Stripe from "stripe";
import { formatChicagoDate } from "@/lib/membership-bank";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

const REQUEST = { timeout: 8000, maxNetworkRetries: 0 } as const;

export type StripeMoneyActivity = {
  id: string;
  when: string;
  label: string;
  description: string;
  amountCents: number;
  feeCents: number;
  netCents: number;
};

export type StripePayoutRow = {
  id: string;
  when: string;
  amountCents: number;
  status: string;
};

export type StripeFinance = {
  configured: boolean;
  error: string | null;
  availableCents: number | null;
  pendingCents: number | null;
  payoutsEnabled: boolean | null;
  bankLast4: string | null;
  activity: StripeMoneyActivity[];
  payouts: StripePayoutRow[];
};

export function sumUsd(
  amounts: { amount: number; currency: string }[] | null | undefined,
): number {
  if (!amounts) return 0;
  return amounts
    .filter((row) => row.currency.toLowerCase() === "usd")
    .reduce((sum, row) => sum + row.amount, 0);
}

export function stripeActivityLabel(type: string): string {
  switch (type) {
    case "charge":
    case "payment":
      return "Payment";
    case "stripe_fee":
      return "Stripe fee";
    case "payout":
      return "Payout";
    case "refund":
      return "Refund";
    case "adjustment":
      return "Adjustment";
    default:
      return type.replaceAll("_", " ");
  }
}

export function bankLast4FromAccount(account: Stripe.Account): string | null {
  const accounts = account.external_accounts?.data ?? [];
  for (const item of accounts) {
    if (item.object === "bank_account" && item.last4) return item.last4;
  }
  return null;
}

function emptyFinance(configured: boolean, error: string | null): StripeFinance {
  return {
    configured,
    error,
    availableCents: null,
    pendingCents: null,
    payoutsEnabled: null,
    bankLast4: null,
    activity: [],
    payouts: [],
  };
}

function activityFromTransaction(
  transaction: Stripe.BalanceTransaction,
): StripeMoneyActivity {
  return {
    id: transaction.id,
    when: formatChicagoDate(new Date(transaction.created * 1000)),
    label: stripeActivityLabel(transaction.type),
    description: transaction.description?.trim() || stripeActivityLabel(transaction.type),
    amountCents: transaction.amount,
    feeCents: transaction.fee,
    netCents: transaction.net,
  };
}

export async function getStripeFinance(): Promise<StripeFinance> {
  if (!isStripeConfigured()) {
    return emptyFinance(false, null);
  }
  const stripe = getStripe();
  if (!stripe) return emptyFinance(false, null);

  const [balanceResult, activityResult, payoutResult, accountResult] =
    await Promise.allSettled([
      stripe.balance.retrieve({}, REQUEST),
      stripe.balanceTransactions.list({ limit: 25 }, REQUEST),
      stripe.payouts.list({ limit: 8 }, REQUEST),
      stripe.accounts.retrieve(null, {}, REQUEST),
    ]);

  const finance = emptyFinance(true, null);
  const problems: string[] = [];

  if (balanceResult.status === "fulfilled") {
    finance.availableCents = sumUsd(balanceResult.value.available);
    finance.pendingCents = sumUsd(balanceResult.value.pending);
  } else {
    problems.push("balance");
    console.error("Stripe balance failed", balanceResult.reason);
  }

  if (activityResult.status === "fulfilled") {
    finance.activity = activityResult.value.data.map(activityFromTransaction);
  } else {
    problems.push("activity");
    console.error("Stripe activity failed", activityResult.reason);
  }

  if (payoutResult.status === "fulfilled") {
    finance.payouts = payoutResult.value.data.map((payout) => ({
      id: payout.id,
      when: formatChicagoDate(new Date((payout.arrival_date || payout.created) * 1000)),
      amountCents: payout.amount,
      status: payout.status,
    }));
  } else {
    problems.push("payouts");
    console.error("Stripe payouts failed", payoutResult.reason);
  }

  if (accountResult.status === "fulfilled") {
    finance.payoutsEnabled = accountResult.value.payouts_enabled;
    finance.bankLast4 = bankLast4FromAccount(accountResult.value);
  } else {
    console.error("Stripe account failed", accountResult.reason);
  }

  if (problems.length > 0 && finance.availableCents == null && finance.activity.length === 0) {
    finance.error = "Stripe did not answer. Refresh in a moment.";
  }

  return finance;
}
