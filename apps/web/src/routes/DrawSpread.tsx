import { DrawSpread } from "@/components/draw/DrawSpread";
import { isExtraSpread } from "@astro/draw";
import { useParams } from "react-router";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

/** /draw/spread/:spread (professional reader plan, Part 5): the free professional spreads, members only. */
export default function DrawSpreadPage() {
  const { t, user } = useSession();
  const { spread = "" } = useParams();
  const known = isExtraSpread(spread);
  const title = known ? t(`app.spreads.${spread}_title`) : t("app.spreads.more_title");
  useTitle(title);
  if (!user) {
    window.location.replace("/sign-up");
    return null;
  }
  if (!known) {
    window.location.replace("/today");
    return null;
  }
  return (
    <>
      <GlassBar back="/today" center={title} />
      <div data-page className="-mx-5 flex flex-col gap-4 lg:mx-0">
        <DrawSpread key={spread} spread={spread} />
      </div>
    </>
  );
}
