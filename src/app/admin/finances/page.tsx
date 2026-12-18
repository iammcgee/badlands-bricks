import { redirect } from "next/navigation";
import { AdminMembershipBank } from "@/components/AdminMembershipBank";
import { AdminStripeMoney } from "@/components/AdminStripeMoney";
import { getAdminAccess } from "@/lib/admin";
import { getMembershipBank } from "@/lib/membership-bank";
import { getStripeFinance } from "@/lib/stripe-finance";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const metadata = { title: "Admin Finances" };

export default async function AdminFinancesPage() {
  const access = await getAdminAccess();
  if (!access) redirect("/admin");

  if (access.role !== "admin") {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 md:px-8">
        <p className="text-sm text-white/60">Only admins can view finances.</p>
      </div>
    );
  }

  const [finance, bank] = await Promise.all([
    getStripeFinance(),
    getMembershipBank().catch((error) => {
      console.error("Membership bank failed", error);
      return null;
    }),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 md:px-8">
      <AdminStripeMoney finance={finance} />
      {bank ? <AdminMembershipBank bank={bank} /> : null}
    </div>
  );
}
