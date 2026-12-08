import { getScope } from "@/lib/scope";
import { Suspense } from "react";
import { getCurrentUser, can } from "@/lib/session";
import { advanceStays } from "@/lib/reviews/service";
import { getReviewHub } from "@/lib/reviews/queries";
import { ReviewHub } from "@/components/reviews/review-hub";

export default async function ReviewsPage() {
  const user = await getCurrentUser();
  await advanceStays(user.teamId);
  const hub = await getReviewHub(await getScope(user));
  return (
    <Suspense>
      <ReviewHub hub={hub} canManage={can(user, "manageKnowledgeBase")} />
    </Suspense>
  );
}
