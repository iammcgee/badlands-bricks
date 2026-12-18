import { formatMoney } from "@/lib/membership-bank";
import type { StripeFinance } from "@/lib/stripe-finance";

function money(cents: number | null): string {
  if (cents == null) return "—";
  return formatMoney(cents);
}

export function AdminStripeMoney({ finance }: { finance: StripeFinance }) {
  if (!finance.configured) {
    return (
      <p className="border border-white/15 px-4 py-4 text-sm text-white/60">
        Stripe is not connected on this server yet. The live site uses the
        Stripe key already saved for checkout.
      </p>
    );
  }

  const holding =
    finance.payoutsEnabled === false ||
    (finance.payoutsEnabled == null && finance.payouts.length === 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl tracking-[0.08em] text-white">
          FINANCES
        </h1>
        <p className="mt-2 max-w-2xl text-white/60">
          Exact amounts from Stripe. A $9.99 membership shows up here after
          Stripe&apos;s fee, the same way it does in the Stripe balance.
        </p>
      </div>

      {finance.error ? (
        <p className="border border-red-400/40 px-4 py-3 text-sm text-red-300">
          {finance.error}
        </p>
      ) : null}

      {holding && finance.availableCents != null && finance.availableCents > 0 ? (
        <p className="border border-brand-orange/40 bg-brand-orange/10 px-4 py-3 text-sm text-white/80">
          {money(finance.availableCents)} is in Stripe and has not been sent to
          the bank. In Stripe, choose Set up payouts and link the Mercury
          checking account.
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="border border-brand-orange/35 bg-brand-orange/5 px-4 py-4">
          <p className="text-xs tracking-[0.14em] text-white/50">IN STRIPE NOW</p>
          <p className="mt-1 font-display text-3xl text-brand-orange">
            {money(finance.availableCents)}
          </p>
          <p className="mt-1 text-xs text-white/45">Payments balance, after fees</p>
        </div>
        <div className="border border-white/15 px-4 py-4">
          <p className="text-xs tracking-[0.14em] text-white/50">ON THE WAY</p>
          <p className="mt-1 font-display text-3xl text-white">
            {money(finance.pendingCents)}
          </p>
          <p className="mt-1 text-xs text-white/45">Pending in Stripe</p>
        </div>
        <div className="border border-white/15 px-4 py-4">
          <p className="text-xs tracking-[0.14em] text-white/50">PAYOUTS</p>
          <p className="mt-1 font-display text-3xl text-white">
            {finance.payoutsEnabled == null
              ? "—"
              : finance.payoutsEnabled
                ? "On"
                : "Off"}
          </p>
          <p className="mt-1 text-xs text-white/45">
            {finance.bankLast4
              ? `Bank ••${finance.bankLast4}`
              : finance.payouts.length > 0
                ? "A bank is receiving payouts"
                : "No bank linked yet"}
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl text-white">Stripe activity</h2>
        {finance.activity.length === 0 ? (
          <p className="text-sm text-white/50">No Stripe activity yet.</p>
        ) : (
          <div className="overflow-x-auto border border-white/15">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs tracking-[0.12em] text-white/45">
                <tr>
                  <th className="px-4 py-3 font-normal">Date</th>
                  <th className="px-4 py-3 font-normal">What</th>
                  <th className="px-4 py-3 font-normal">Amount</th>
                  <th className="px-4 py-3 font-normal">Fee</th>
                  <th className="px-4 py-3 font-normal">Net</th>
                </tr>
              </thead>
              <tbody>
                {finance.activity.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-white/10 text-white/75 last:border-b-0"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-white/55">
                      {row.when}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{row.label}</p>
                      <p className="text-xs text-white/45">{row.description}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-white">
                      {formatMoney(row.amountCents)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-white/55">
                      {row.feeCents > 0 ? formatMoney(row.feeCents) : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-white">
                      {formatMoney(row.netCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl text-white">Payouts to the bank</h2>
        {finance.payouts.length === 0 ? (
          <p className="text-sm text-white/50">
            Stripe has not sent a payout yet. Money stays in the Stripe balance
            until a bank is linked.
          </p>
        ) : (
          <div className="overflow-x-auto border border-white/15">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs tracking-[0.12em] text-white/45">
                <tr>
                  <th className="px-4 py-3 font-normal">Arrives</th>
                  <th className="px-4 py-3 font-normal">Amount</th>
                  <th className="px-4 py-3 font-normal">Status</th>
                </tr>
              </thead>
              <tbody>
                {finance.payouts.map((payout) => (
                  <tr
                    key={payout.id}
                    className="border-b border-white/10 text-white/75 last:border-b-0"
                  >
                    <td className="px-4 py-3">{payout.when}</td>
                    <td className="px-4 py-3 text-white">
                      {formatMoney(payout.amountCents)}
                    </td>
                    <td className="px-4 py-3 uppercase tracking-[0.08em] text-white/60">
                      {payout.status.replaceAll("_", " ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-white/40">
          Who is paying is listed below. The dollar amounts above are the
          Stripe ledger.
        </p>
      </section>
    </div>
  );
}
