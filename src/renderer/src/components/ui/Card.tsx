/** A card: a box that sits on a page, with an optional header strip and the
 *  content below it. The Settings sections and the Integrations page are
 *  built from it, so the two look the same.
 *
 *    <Card>
 *      <CardHeader className="flex items-center gap-2">…title…</CardHeader>
 *      <div className="px-4 py-4 flex flex-col gap-4">…content…</div>
 *    </Card>
 *
 *  The card owns its surface, border and rounding; the content keeps its own
 *  padding, because some cards hold full-width rows. */
export function Card({ className = '', children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`bg-card border border-line-soft rounded-lg overflow-hidden ${className}`.trimEnd()}>
      {children}
    </div>
  )
}

/** The strip at the top of a card. Pass layout classes for what it holds
 *  (`flex items-center gap-2` for an icon and a title). */
export function CardHeader({ className = '', children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`px-4 py-2.5 border-b border-line-soft ${className}`.trimEnd()}>
      {children}
    </div>
  )
}
