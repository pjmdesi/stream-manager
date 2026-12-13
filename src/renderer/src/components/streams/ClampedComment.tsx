import { useState, useEffect, useRef } from 'react'
import { Tooltip } from '../ui/Tooltip'

// Only renders the Tooltip when the text is actually truncated by line-clamp.

export function ClampedComment({ text, maxLines = 3 }: { text: string; maxLines?: number }) {
  const spanRef = useRef<HTMLSpanElement>(null)
  const [clamped, setClamped] = useState(false)

  useEffect(() => {
    const el = spanRef.current
    if (el) setClamped(el.scrollHeight > el.clientHeight)
  }, [text, maxLines])

  // Inline -webkit-line-clamp lets each instance use a different clamp value
  // (the Tailwind line-clamp-N classes can't be parameterised). The element
  // still needs `display: -webkit-box` and the orient property for the clamp
  // to take effect.
  const span = (
    <span
      ref={spanRef}
      className="text-[10px] leading-tight text-secondary whitespace-pre-wrap overflow-hidden"
      style={{
        display: '-webkit-box',
        WebkitLineClamp: maxLines,
        WebkitBoxOrient: 'vertical',
      }}
    >
      {text}
    </span>
  )

  // Always render a block-level wrapper so both clamped and non-clamped states
  // stay out of inline formatting context — prevents the Tooltip's inline-flex
  // wrapper from adding descender space and making the row taller.
  return (
    <div className="leading-[0]">
      {clamped ? (
        <Tooltip content={<span className="whitespace-pre-wrap">{text}</span>} side="left" width="w-72">{span}</Tooltip>
      ) : span}
    </div>
  )
}
