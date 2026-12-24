import { DrawOracle } from "../draw/DrawOracle";
import { useLocation } from "react-router";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

/** /draw/oracle-one and /draw/oracle-three (spec 2026-12-20 §5): members only, like Three pairs. */
export default function DrawOraclePage() {
  const { t, user } = useSession();
  const three = useLocation().pathname === "/draw/oracle-three";
  const title = t(three ? "app.oracle.three_meta" : "app.oracle.one_meta");
  useTitle(title);
  if (!user) {
    window.location.replace("/sign-up");
    return null;
  }
  return (
    <>
      <GlassBar back="/today" center={title} />
      <div data-page>
        <DrawOracle key={three ? "three" : "one"} spread={three ? "oracle_three" : "oracle_one"} />
      </div>
    </>
  );
}
