import { redirect } from "next/navigation";

export default async function LegacyTodayPage({ searchParams }: {
  searchParams: Promise<{ scope?: string | string[] }>;
}) {
  const { scope } = await searchParams;
  redirect(scope === "team" ? "/dashboard?scope=team" : "/dashboard");
}
