/**
 * Shown the moment a portal page is opened, while the server builds it: the loading line from the app, and placeholder
 * blocks shaped like a page header and two panels. The sidebar stays, since it belongs to the layout.
 */
export default function PortalLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <div className="progress-line" aria-hidden="true" />
      <p className="sr-only" role="status">Loading the page…</p>
      <div className="flex flex-col gap-2 border-b border-accent/12 pb-4" aria-hidden="true">
        <div className="sk h-6 w-48 max-w-[60%]" />
        <div className="sk h-3.5 w-[min(520px,90%)]" />
      </div>
      {[3, 2].map((rows, i) => (
        <div key={i} className="panel flex flex-col gap-3 p-5" aria-hidden="true">
          <div className="sk h-4 w-40 max-w-[50%]" />
          {Array.from({ length: rows }, (_, k) => (
            <div key={k} className="sk h-11" style={k === rows - 1 ? { width: "60%" } : undefined} />
          ))}
        </div>
      ))}
    </div>
  );
}
