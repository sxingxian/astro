import type { DeskRequest } from "@astro/app-core/paid/reader/desk";
import { DrawOne } from "../draw/DrawOne";
import { DrawThree } from "../draw/DrawThree";
import { useEffect } from "react";
import { useParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { go } from "../nav";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

/** The reader picks the person's cards from Astro's sealed deck (R4b), with the same fan as the person's own pick. */
export default function DeskPickPage() {
  const { t, config } = useSession();
  useTitle(t("app.desk.write_meta"));
  const { id = "" } = useParams();
  const { data, error } = useData<DeskRequest>(`/api/desk/${encodeURIComponent(id)}`);
  const ready = data?.status === "reader_picking";
  useEffect(() => {
    if ((data && !ready) || error?.status === 404) go(data ? `/desk/${data.id}` : "/desk", { replace: true });
  }, [data, ready, error]);
  if (error && error.status !== 404) return <Failed error={error} />;
  if (!data || !ready) return <Loading />;
  // The deck is sealed at the first pick, so before it there are sizes but no fingerprint yet.
  const paid = {
    readingId: data.id,
    pickUrl: `/api/desk/${encodeURIComponent(data.id)}/pick`,
    doneUrl: `/desk/${data.id}`,
    state: { sessionId: "", status: "picking" as const, decks: data.deck.map((d) => ({ stage: d.stage as "single" | "majors" | "minors", size: d.size, fingerprint: "", picks: d.picks })) }
  };
  return (
    <>
      <GlassBar back={`/desk/${encodeURIComponent(data.id)}`} center={t("app.desk.write_meta")} />
      <div data-page>
      {data.spread === "one" ? <DrawOne mode={config.turnstileMode} siteKey={config.turnstileSiteKey} paid={paid} /> : <DrawThree paid={paid} />}
      </div>
    </>
  );
}
