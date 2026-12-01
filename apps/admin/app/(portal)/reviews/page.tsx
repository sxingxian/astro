import { can, getSetting } from "@astro/server";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { ReviewsClient } from "@/components/reviews/ReviewsClient";
import { getDb } from "@/lib/db";
import { pageStaff } from "@/lib/page";
import { listReviews } from "@/lib/reviews";

export const metadata = { title: "Reviews" };
export const dynamic = "force-dynamic";

export default async function ReviewsPage() {
  const staff = await pageStaff("reviews.moderate");
  if (!staff) return <NoAccess />;
  const db = getDb();
  const [reviews, commentsOn] = await Promise.all([listReviews(db, staff, "all"), getSetting(db, "review_comments_on")]);
  return (
    <>
      <PageHeader title="Reviews" lede="Reviews of real readers, newest first. Stars always count; you can hide a comment and bring it back. Who wrote a review is never shown, here or anywhere." />
      <ReviewsClient reviews={reviews} commentsOn={commentsOn} canSwitch={can(staff.role, "reviews.comments")} />
    </>
  );
}
