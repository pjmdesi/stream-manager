import { Select } from './Input'

/**
 * Compact dropdown for picking one topic/game tag from a stream's list.
 *
 * Used by the Twitch-category picker in the stream detail sidebar and
 * intended for reuse in the future stream-dashboard popout, where the
 * streamer switches the live Twitch category without touching the
 * title's `{topic}` (which stays pinned to the primary topic).
 */

interface TopicSelectProps {
  topics: string[]
  /** Currently selected topic (should be one of `topics`). */
  value: string
  onChange: (topic: string) => void
  /** Without a frame, inside a box that has one (the sidebar's override row). */
  ghost?: boolean
  /** For its place in a row. */
  className?: string
  'aria-label'?: string
}

export function TopicSelect({ topics, value, onChange, ghost, className = '', ...rest }: TopicSelectProps) {
  return (
    <Select
      size="sm"
      ghost={ghost}
      value={value}
      onChange={e => onChange(e.target.value)}
      options={topics.map(t => ({ value: t, label: t }))}
      wrapperClassName={className}
      {...rest}
    />
  )
}
