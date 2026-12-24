import { DrawThree } from "../draw/DrawThree";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

export default function DrawThreePage() {
  const { t, user } = useSession();
  useTitle(t("app.draw.three_meta"));
  if (!user) {
    window.location.replace("/sign-up");
    return null;
  }
  return (
    <>
      <GlassBar back="/today" center={t("app.draw.three_meta")} />
      <div data-page>
        <DrawThree />
      </div>
    </>
  );
}
