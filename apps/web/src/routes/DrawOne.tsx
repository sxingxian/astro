import { DrawOne } from "../draw/DrawOne";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

export default function DrawOnePage() {
  const { t, config, user } = useSession();
  useTitle(t("app.draw.one_meta"));
  return (
    <>
      <GlassBar back="/today" center={t("app.draw.one_meta")} />
      <div data-page>
        <DrawOne mode={config.turnstileMode} siteKey={config.turnstileSiteKey} member={Boolean(user)} />
      </div>
    </>
  );
}
