import Link from "next/link";
import {
  chicagoMonthStart,
  formatChicagoDate,
  formatMoney,
  type MembershipBank,
} from "@/lib/membership-bank";

function labelClass(label: string): string {
  if (label === "PAYING") {
    return "bg-green-400/15 text-green-400";
  }
  if (label === "BEHIND") {
    return "bg-red-400/15 text-red-300";
  }
  if (label === "FREE MONTH") {
    return "bg-brand-orange/15 text-brand-orange";
  }
  if (label === "CANCELING") {
    return "bg-amber-300/15 text-amber-200";
  }
  return "border border-white/20 text-white/60";
}

export function AdminMembershipBank({ bank }: { bank: MembershipBank }) {
  const together = bank.collectedCents + bank.shopCollectedCents;
  const monthName = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "long",
  }).format(new Date());

  const syncNote = !bank.sync.configured
    ? "Stripe isn't connected on this server, so new charges won't show until it is."
    : bank.sync.error
      ? "Couldn't reach Stripe just now. Totals below are charges already saved."
      : bank.sync.synced
        ? "Pulled the latest paid membership charges from Stripe."
        : "Using membership charges already saved. Stripe is checked about once a minute.";

  return (
    <section className="space-y-4 border border-white/15 p-5">
      <div>
        <h2 className="font-display text-2xl text-white">Membership bank</h2>
        <p className="mt-1 text-sm text-white/55">
          Who is paying for a Badlands Plan, and how much membership money has
          come in. A free first month is not counted as money yet.
        </p>
        <p className="mt-1 text-xs text-white/40">
          {syncNote} Exact Stripe totals, after fees, are on{" "}
          <Link href="/admin/finances" className="text-brand-orange hover:underline">
            Finances
          </Link>
          .
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-brand-orange/35 bg-brand-orange/5 px-4 py-4">
          <p className="text-xs tracking-[0.14em] text-white/50">
            MEMBERSHIPS COLLECTED
          </p>
          <p className="mt-1 font-display text-3xl text-brand-orange">
            {formatMoney(bank.collectedCents)}
          </p>
          <p className="mt-1 text-xs text-white/45">
            All paid plan charges
          </p>
        </div>
        <div className="border border-white/15 px-4 py-4">
          <p className="text-xs tracking-[0.14em] text-white/50">
            {monthName.toUpperCase()} SO FAR
          </p>
          <p className="mt-1 font-display text-3xl text-white">
            {formatMoney(bank.monthCents)}
          </p>
          <p className="mt-1 text-xs text-white/45">
            Membership charges since {formatChicagoDate(chicagoMonthStart())} CT
          </p>
        </div>
        <div className="border border-white/15 px-4 py-4">
          <p className="text-xs tracking-[0.14em] text-white/50">EACH MONTH</p>
          <p className="mt-1 font-display text-3xl text-white">
            {formatMoney(bank.monthlyCents)}
          </p>
          <p className="mt-1 text-xs text-white/45">
            {bank.payingCount} renewing at {formatMoney(bank.priceCents)}
            {bank.endingCount > 0 ? ` · ${bank.endingCount} canceling` : ""}
            {bank.trialCount > 0 ? ` · ${bank.trialCount} free month` : ""}
            {bank.behindCount > 0 ? ` · ${bank.behindCount} behind` : ""}
          </p>
        </div>
        <div className="border border-white/15 px-4 py-4">
          <p className="text-xs tracking-[0.14em] text-white/50">ALL MONEY IN</p>
          <p className="mt-1 font-display text-3xl text-white">
            {formatMoney(together)}
          </p>
          <p className="mt-1 text-xs text-white/45">
            Memberships {formatMoney(bank.collectedCents)} · build sales{" "}
            {formatMoney(bank.shopCollectedCents)}
          </p>
        </div>
      </div>

      {bank.rows.length === 0 ? (
        <p className="text-sm text-white/50">
          No one is paying for a membership yet. When a plan charge goes
          through, that person shows up here.
        </p>
      ) : (
        <div className="overflow-x-auto border border-white/15">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-white/10 text-xs tracking-[0.12em] text-white/45">
              <tr>
                <th className="px-4 py-3 font-normal">Who</th>
                <th className="px-4 py-3 font-normal">Plan</th>
                <th className="px-4 py-3 font-normal">Each month</th>
                <th className="px-4 py-3 font-normal">Collected</th>
                <th className="px-4 py-3 font-normal">Billing</th>
              </tr>
            </thead>
            <tbody>
              {bank.rows.map((row) => (
                <tr
                  key={row.key}
                  className="border-b border-white/10 text-white/75 last:border-b-0"
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold text-white">{row.name}</p>
                    <p className="text-xs text-white/45">{row.email}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 text-[10px] font-bold tracking-[0.1em] ${labelClass(row.label)}`}
                    >
                      {row.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-white">
                    {row.monthlyCents > 0 ? formatMoney(row.monthlyCents) : "—"}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-white">
                    {formatMoney(row.collectedCents)}
                  </td>
                  <td className="px-4 py-3 text-white/55">{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
