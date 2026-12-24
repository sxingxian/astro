import { DrawSeason } from "../draw/DrawSeason";
import { useParams } from "react-router";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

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
    <>
      <GlassBar back="/today" center={t("app.season.meta")} />
      <div data-page>
        <DrawSeason key={key} seasonKey={key} />
      </div>
    </>
  );
}
