import { can } from "@astro/server";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { ReadersClient } from "@/components/readers/ReadersClient";
import { getDb } from "@/lib/db";
import { pageStaff } from "@/lib/page";
import { listReaders } from "@/lib/reader-admin";

export const metadata = { title: "Readers" };
export const dynamic = "force-dynamic";

export default async function ReadersPage() {
  const staff = await pageStaff("readers.view");
  if (!staff) return <NoAccess />;
  return (
    <>
      <PageHeader title="Readers" lede="Everyone with the reader role. Profile changes show to people only once the owner approves them. Questions and replies are never shown here." />
      <ReadersClient readers={await listReaders(getDb(), staff)} canApprove={can(staff.role, "readers.approve")} canZiwei={can(staff.role, "readers.ziwei")} />
    </>
  );
}
