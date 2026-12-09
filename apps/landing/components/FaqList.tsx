/** Questions and answers as plain <details>: they open without JavaScript and work with a keyboard. The first starts open. */
export function FaqList({ items }: { items: readonly { q: string; a: string }[] }) {
  return (
    <div className="border-b border-accent/15" data-anim="reveal">
      {items.map((item, i) => (
        <details key={i} className="faq border-t border-accent/15" open={i === 0}>
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-medium">
            <span>{item.q}</span>
            <span aria-hidden="true" className="faq-mark text-2xl leading-none text-accent" />
          </summary>
          <p className="m-0 mb-6 max-w-[720px] leading-[1.7] text-haze">{item.a}</p>
        </details>
      ))}
    </div>
  );
}
