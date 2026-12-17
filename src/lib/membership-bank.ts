import type Stripe from "stripe";
import { getPlanPriceCents } from "@/lib/plan";
import { prisma } from "@/lib/prisma";
import { getStripe, isStripeConfigured } from "@/lib/stripe";

const CHICAGO = "America/Chicago";
const SYNC_GAP_MS = 60_000;
const MAX_INVOICE_PAGES = 10;

let lastSyncAt = 0;

export type MembershipSync = {
  configured: boolean;
  synced: boolean;
  imported: number;
  error: boolean;
};

export type MembershipPayer = {
  key: string;
  name: string;
  email: string;
  label: string;
  monthlyCents: number;
  collectedCents: number;
  detail: string;
};

export type MembershipBank = {
  collectedCents: number;
  monthCents: number;
  shopCollectedCents: number;
  shopMonthCents: number;
  payingCount: number;
  endingCount: number;
  trialCount: number;
  behindCount: number;
  monthlyCents: number;
  priceCents: number;
  rows: MembershipPayer[];
  sync: MembershipSync;
};

type InvoiceShape = {
  id: string;
  amount_paid?: number | null;
  currency?: string | null;
  customer?: string | { id: string } | null;
  customer_email?: string | null;
  created?: number | null;
  status_transitions?: { paid_at?: number | null } | null;
  subscription?: string | { id: string } | null;
  metadata?: Stripe.Metadata | null;
  parent?: {
    type?: string;
    subscription_details?: {
      subscription?: string | { id: string } | null;
      metadata?: Stripe.Metadata | null;
    } | null;
  } | null;
};

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export function subscriptionIdFromInvoice(invoice: InvoiceShape): string | null {
  const legacy = idOf(invoice.subscription);
  if (legacy) return legacy;
  return idOf(invoice.parent?.subscription_details?.subscription);
}

export function formatMoney(cents: number): string {
  const amount = Number.isFinite(cents) ? cents : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount / 100);
}

export function formatChicagoDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CHICAGO,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

/** Midnight at the start of the current month in America/Chicago. */
export function chicagoMonthStart(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CHICAGO,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const probe = new Intl.DateTimeFormat("en-US", {
    timeZone: CHICAGO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  for (let hour = 0; hour < 36; hour += 1) {
    const zoned = probe.formatToParts(start);
    const zonedMonth = Number(zoned.find((part) => part.type === "month")?.value);
    const zonedDay = Number(zoned.find((part) => part.type === "day")?.value);
    const zonedHour = Number(zoned.find((part) => part.type === "hour")?.value);
    if (zonedMonth === month && zonedDay === 1 && zonedHour === 0) return start;
    start.setUTCHours(start.getUTCHours() + 1);
  }
  return start;
}

export function membershipBillingLabel(input: {
  status: string;
  cancelAtPeriodEnd: boolean;
}): string {
  if (input.status === "trialing") return "FREE MONTH";
  if (input.status === "past_due" || input.status === "unpaid") return "BEHIND";
  if (input.status === "active" && input.cancelAtPeriodEnd) return "CANCELING";
  if (input.status === "active") return "PAYING";
  if (input.status === "canceled") return "ENDED";
  return input.status.replaceAll("_", " ").toUpperCase();
}

function invoiceUserId(invoice: InvoiceShape): string | null {
  const fromInvoice = invoice.metadata?.userId;
  if (fromInvoice) return fromInvoice;
  return invoice.parent?.subscription_details?.metadata?.userId || null;
}

function paidAtFromInvoice(invoice: InvoiceShape): Date {
  const unix =
    invoice.status_transitions?.paid_at || invoice.created || Date.now() / 1000;
  return new Date(unix * 1000);
}

export async function recordMembershipPayment(invoice: Stripe.Invoice) {
  const shaped = invoice as Stripe.Invoice & InvoiceShape;
  const amountCents = shaped.amount_paid ?? 0;
  const subscriptionId = subscriptionIdFromInvoice(shaped);
  if (!shaped.id || amountCents <= 0 || !subscriptionId) return null;

  const customerId = idOf(shaped.customer);
  const email = shaped.customer_email?.trim().toLowerCase() || null;
  const metadataUserId = invoiceUserId(shaped);
  const userId = await resolvePayerUserId({
    metadataUserId,
    subscriptionId,
    customerId,
    email,
  });

  return prisma.planPayment.upsert({
    where: { stripeInvoiceId: shaped.id },
    create: {
      userId,
      stripeInvoiceId: shaped.id,
      stripeSubscriptionId: subscriptionId,
      stripeCustomerId: customerId,
      customerEmail: email,
      amountCents,
      currency: (shaped.currency || "usd").toLowerCase(),
      paidAt: paidAtFromInvoice(shaped),
    },
    update: {
      userId,
      stripeSubscriptionId: subscriptionId,
      stripeCustomerId: customerId,
      customerEmail: email,
      amountCents,
      currency: (shaped.currency || "usd").toLowerCase(),
      paidAt: paidAtFromInvoice(shaped),
    },
  });
}

async function resolvePayerUserId(input: {
  metadataUserId: string | null;
  subscriptionId: string | null;
  customerId: string | null;
  email: string | null;
}) {
  if (input.metadataUserId) {
    const user = await prisma.user.findUnique({
      where: { id: input.metadataUserId },
      select: { id: true },
    });
    if (user) return user.id;
  }

  if (input.subscriptionId) {
    const subscription = await prisma.planSubscription.findUnique({
      where: { stripeSubscriptionId: input.subscriptionId },
      select: { userId: true },
    });
    if (subscription) return subscription.userId;
  }

  if (input.customerId) {
    const subscription = await prisma.planSubscription.findFirst({
      where: { stripeCustomerId: input.customerId },
      select: { userId: true },
    });
    if (subscription) return subscription.userId;
  }

  if (input.email) {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (user) return user.id;
  }

  return null;
}

export async function syncMembershipPaymentsFromStripe(): Promise<MembershipSync> {
  if (!isStripeConfigured()) {
    return { configured: false, synced: false, imported: 0, error: false };
  }
  if (Date.now() - lastSyncAt < SYNC_GAP_MS) {
    return { configured: true, synced: false, imported: 0, error: false };
  }

  const stripe = getStripe();
  if (!stripe) {
    return { configured: false, synced: false, imported: 0, error: false };
  }

  try {
    let imported = 0;
    let startingAfter: string | undefined;
    for (let page = 0; page < MAX_INVOICE_PAGES; page += 1) {
      const list = await stripe.invoices.list({
        status: "paid",
        limit: 100,
        starting_after: startingAfter,
      });
      for (const invoice of list.data) {
        const saved = await recordMembershipPayment(invoice);
        if (saved) imported += 1;
      }
      if (!list.has_more || list.data.length === 0) break;
      startingAfter = list.data[list.data.length - 1]?.id;
    }
    lastSyncAt = Date.now();
    return { configured: true, synced: true, imported, error: false };
  } catch (error) {
    console.error("Membership payment sync failed", error);
    return { configured: true, synced: false, imported: 0, error: true };
  }
}

function payerDetail(input: {
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
}): string {
  const when = input.currentPeriodEnd
    ? formatChicagoDate(input.currentPeriodEnd)
    : null;
  if (input.status === "trialing") {
    return when ? `Free until ${when} CT` : "First month free";
  }
  if (input.status === "active" && input.cancelAtPeriodEnd) {
    return when ? `Ends ${when} CT` : "Cancels at period end";
  }
  if (input.status === "active") {
    return when ? `Renews ${when} CT` : "Renews monthly";
  }
  if (input.status === "past_due" || input.status === "unpaid") {
    return when ? `Was due ${when} CT` : "Payment behind";
  }
  if (input.status === "canceled") {
    return when ? `Ended ${when} CT` : "Plan ended";
  }
  return when ? when : "No renewal date yet";
}

function sortRank(label: string): number {
  if (label === "BEHIND") return 0;
  if (label === "PAYING") return 1;
  if (label === "CANCELING") return 2;
  if (label === "FREE MONTH") return 3;
  if (label === "PAID BEFORE") return 4;
  return 5;
}

export async function loadMembershipBank(
  sync: MembershipSync,
): Promise<MembershipBank> {
  const monthStart = chicagoMonthStart();
  const priceCents = getPlanPriceCents();
  const paidOrders = { status: { in: ["paid", "fulfilled"] } };

  const [payments, subscriptions, shopAll, shopMonth] = await Promise.all([
    prisma.planPayment.findMany({
      select: {
        userId: true,
        stripeCustomerId: true,
        customerEmail: true,
        amountCents: true,
        currency: true,
        paidAt: true,
      },
    }),
    prisma.planSubscription.findMany({
      select: {
        userId: true,
        status: true,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: true,
        stripeCustomerId: true,
        user: {
          select: {
            name: true,
            email: true,
            foundingMemberNumber: true,
          },
        },
      },
    }),
    prisma.order.aggregate({
      where: paidOrders,
      _sum: { totalCents: true },
    }),
    prisma.order.aggregate({
      where: { ...paidOrders, createdAt: { gte: monthStart } },
      _sum: { totalCents: true },
    }),
  ]);

  const usdPayments = payments.filter(
    (payment) => payment.currency.toLowerCase() === "usd",
  );
  const collectedCents = usdPayments.reduce(
    (sum, payment) => sum + payment.amountCents,
    0,
  );
  const monthCents = usdPayments.reduce((sum, payment) => {
    return payment.paidAt >= monthStart ? sum + payment.amountCents : sum;
  }, 0);

  const collectedByUser = new Map<string, number>();
  const collectedByCustomer = new Map<string, number>();
  for (const payment of usdPayments) {
    if (payment.userId) {
      collectedByUser.set(
        payment.userId,
        (collectedByUser.get(payment.userId) || 0) + payment.amountCents,
      );
    } else if (payment.stripeCustomerId) {
      collectedByCustomer.set(
        payment.stripeCustomerId,
        (collectedByCustomer.get(payment.stripeCustomerId) || 0) +
          payment.amountCents,
      );
    }
  }

  let payingCount = 0;
  let endingCount = 0;
  let trialCount = 0;
  let behindCount = 0;
  let monthlyCents = 0;

  const rows: MembershipPayer[] = [];
  const seenCustomers = new Set<string>();

  for (const subscription of subscriptions) {
    const label = membershipBillingLabel(subscription);
    const renewing = subscription.status === "active" && !subscription.cancelAtPeriodEnd;
    const ending = subscription.status === "active" && subscription.cancelAtPeriodEnd;
    if (renewing) {
      payingCount += 1;
      monthlyCents += priceCents;
    } else if (ending) {
      endingCount += 1;
    } else if (subscription.status === "trialing") {
      trialCount += 1;
    } else if (subscription.status === "past_due" || subscription.status === "unpaid") {
      behindCount += 1;
    }

    const worthShowing =
      label === "PAYING" ||
      label === "CANCELING" ||
      label === "FREE MONTH" ||
      label === "BEHIND" ||
      (collectedByUser.get(subscription.userId) || 0) > 0;
    if (!worthShowing) continue;

    if (subscription.stripeCustomerId) {
      seenCustomers.add(subscription.stripeCustomerId);
    }

    const founding =
      subscription.user.foundingMemberNumber != null
        ? ` · Founding #${subscription.user.foundingMemberNumber}`
        : "";

    rows.push({
      key: subscription.userId,
      name: subscription.user.name,
      email: subscription.user.email,
      label,
      monthlyCents: renewing ? priceCents : 0,
      collectedCents: collectedByUser.get(subscription.userId) || 0,
      detail: `${payerDetail(subscription)}${founding}`,
    });
  }

  for (const [customerId, collected] of collectedByCustomer) {
    if (seenCustomers.has(customerId) || collected <= 0) continue;
    const sample = usdPayments.find(
      (payment) => payment.stripeCustomerId === customerId && !payment.userId,
    );
    rows.push({
      key: customerId,
      name: "Stripe customer",
      email: sample?.customerEmail || customerId,
      label: "PAID BEFORE",
      monthlyCents: 0,
      collectedCents: collected,
      detail: "Charge saved, no matching account",
    });
  }

  rows.sort((a, b) => {
    const rank = sortRank(a.label) - sortRank(b.label);
    if (rank !== 0) return rank;
    if (b.collectedCents !== a.collectedCents) {
      return b.collectedCents - a.collectedCents;
    }
    return a.name.localeCompare(b.name);
  });

  return {
    collectedCents,
    monthCents,
    shopCollectedCents: shopAll._sum.totalCents || 0,
    shopMonthCents: shopMonth._sum.totalCents || 0,
    payingCount,
    endingCount,
    trialCount,
    behindCount,
    monthlyCents,
    priceCents,
    rows,
    sync,
  };
}

export async function getMembershipBank(): Promise<MembershipBank> {
  const sync = await syncMembershipPaymentsFromStripe();
  return loadMembershipBank(sync);
}
