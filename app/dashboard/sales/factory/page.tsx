import { redirect } from "next/navigation";
import { requireDashboardContext } from "@/lib/dashboard/data";

export default async function RetiredBuilder() {
  await requireDashboardContext();
  redirect("/dashboard/sales");
}
