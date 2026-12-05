import type { PaidView } from "@astro/app-core/paid/checkout";
import { DrawOne } from "@/components/draw/DrawOne";
import { DrawThree } from "@/components/draw/DrawThree";
import { go } from "@/lib/go";
import { useEffect } from "react";
import { useParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";

/** Picking a paid question's cards from its sealed decks, with the same fan as the daily draws. */
export default function AskPickPage() {
  const { t, config } = useSession();
  useTitle(t("app.paid.meta"));
  const { id = "" } = useParams();
  const { data, error } = useData<PaidView>(`/api/ask/${encodeURIComponent(id)}`);
  const ready = data?.status === "picking" && data.reading;
  useEffect(() => {
    if (data && !ready) go(`/ask/${data.id}`, { replace: true });
  }, [data, ready]);
  if (error) return <Failed error={error} />;
  if (!data || !data.reading || !ready) return <Loading />;
  const paid = { readingId: data.id, state: { sessionId: data.reading.sessionId, status: data.reading.status, deck: data.reading.deck, decks: data.reading.decks } };
  return (
    <div data-page className="-mx-5 flex flex-col gap-4 lg:mx-0">
      {data.spread === "one" ? <DrawOne mode={config.turnstileMode} siteKey={config.turnstileSiteKey} paid={paid} /> : <DrawThree paid={paid} />}
    </div>
  );
}
