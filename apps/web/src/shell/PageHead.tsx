import type { ReactNode } from "react";

/** The top of a menu screen (Horizon, stage 3): its name, large and light, with a choice of plain words at the right. */
export function PageHead({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0">
      <h1 className="page-title">{title}</h1>
      {children ? <div className="-mx-3 flex">{children}</div> : null}
    </div>
  );
}
