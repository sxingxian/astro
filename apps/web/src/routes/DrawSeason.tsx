import { DrawSeason } from "@/components/draw/DrawSeason";
import { useParams } from "react-router";
import { useSession, useTitle } from "../session";

/** Drawing a seasonal spread (Plan 5 Part 4b): accounts only; the key comes from Today's card. */
export default function DrawSeasonPage() {
  const { key = "" } = useParams();
  const { t, user } = useSession();
  useTitle(t("app.season.meta"));
  if (!user) {
    window.location.replace("/sign-up");
    return null;
  }
  return (
    <div data-page className="-mx-5 flex flex-col gap-4 lg:mx-0">
      <DrawSeason key={key} seasonKey={key} />
    </div>
  );
}
