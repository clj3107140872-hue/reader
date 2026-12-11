import type { ReactElement } from 'react'

function SunIcon(): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.3 4.3l1.6 1.6M18.1 18.1l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.3 19.7l1.6-1.6M18.1 5.9l1.6-1.6" />
    </svg>
  )
}

function MoonIcon(): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20.4 14.6A8.5 8.5 0 0 1 9.4 3.6a8.5 8.5 0 1 0 11 11Z" />
    </svg>
  )
}

/** 日间 / 夜间切换：显示的是「点一下会进入的模式」的反向图标。 */
export default function ThemeToggle({
  night,
  onToggle
}: {
  night: boolean
  onToggle: () => void
}) {
  const label = night ? '切换到日间模式' : '切换到夜间模式'
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={onToggle}
      title={label}
      aria-label={label}
      aria-pressed={night}
    >
      {night ? <SunIcon /> : <MoonIcon />}
    </button>
  )
}
