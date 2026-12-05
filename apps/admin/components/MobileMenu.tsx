"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Brand } from "./Brand";

/** Below 1024 px: a top bar with the brand and a Menu button that opens the portal menu in a native modal panel. */
export function MobileMenu({ children }: { children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  // Choosing a page closes the panel; the new page is what the person wants to see.
  useEffect(() => dialog.current?.close(), [path]);
  return (
    <div className="lg:hidden sticky top-0 z-30 flex items-center gap-2 h-14 px-3 border-b border-accent/12 bg-deep/95 backdrop-blur">
      <span className="px-1 flex items-center gap-2">
        <Brand />
        <span className="text-[11px] text-muted">Admin</span>
      </span>
      <button type="button" className="btn ml-auto min-h-11" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        Menu
      </button>
      <dialog
        ref={dialog}
        aria-label="Menu"
        className="menu-panel"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close(); // a tap on the dimmed backdrop
        }}
      >
        <div className="flex flex-col gap-4.5 h-full box-border px-3.5 py-4 overflow-y-auto">
          <div className="flex items-center gap-2 pl-2">
            <Brand />
            <button type="button" className="ml-auto size-11 flex items-center justify-center rounded-[10px] text-haze bg-transparent border-0 cursor-pointer" aria-label="Close menu" onClick={() => dialog.current?.close()}>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </div>
  );
}
