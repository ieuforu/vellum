interface IconProps {
  size?: number
}

export function CursorIcon({ size = 15 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3.2 2.2L12.6 6.8L8.4 8.4L6.8 12.6L3.2 2.2Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function HandIcon({ size = 15 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6.2 7.5V3.4C6.2 2.9 6.6 2.5 7.1 2.5C7.6 2.5 8 2.9 8 3.4V7M8 6.5V2.8C8 2.3 8.4 1.9 8.9 1.9C9.4 1.9 9.8 2.3 9.8 2.8V7M9.8 6.8V3.8C9.8 3.3 10.2 2.9 10.7 2.9C11.2 2.9 11.6 3.3 11.6 3.8V7.6M11.6 7.4V5.3C11.6 4.8 12 4.4 12.5 4.4C13 4.4 13.4 4.8 13.4 5.3V9.6C13.4 12.1 11.6 14 9.1 14H8.2C6.4 14 5.2 13 4.2 11.4L2.7 8.9C2.4 8.4 2.6 7.8 3.1 7.5C3.6 7.2 4.2 7.4 4.5 7.9L6.2 9.8V7.5Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function CardAddIcon({ size = 15 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="2.2"
        y="3"
        width="11.6"
        height="10"
        rx="2.4"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <path
        d="M8 5.7V10.3M5.7 8H10.3"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function ConnectIcon({ size = 15 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="3.4" cy="11.8" r="1.9" stroke="currentColor" strokeWidth="1.35" />
      <circle cx="12.6" cy="4.2" r="1.9" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M5.3 11.8C8.5 11.8 7.5 4.2 10.7 4.2"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function XRayIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.3" />
      <rect x="4.6" y="4.6" width="4.4" height="4.4" stroke="currentColor" strokeWidth="1.15" />
      <rect x="7" y="7" width="4.4" height="4.4" stroke="currentColor" strokeWidth="1.15" />
    </svg>
  )
}

export function SunMoonIcon({ size = 14, isDark }: IconProps & { isDark: boolean }) {
  if (isDark) {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.35" />
        <path
          d="M8 1.8V3.1M8 12.9V14.2M1.8 8H3.1M12.9 8H14.2M3.6 3.6L4.5 4.5M11.5 11.5L12.4 12.4M12.4 3.6L11.5 4.5M4.5 11.5L3.6 12.4"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M12.9 9.8A5.3 5.3 0 0 1 6.2 3.1a5.4 5.4 0 1 0 6.7 6.7Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function FitIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.5 5.5V3.5C2.5 2.95 2.95 2.5 3.5 2.5H5.5M10.5 2.5H12.5C13.05 2.5 13.5 2.95 13.5 3.5V5.5M13.5 10.5V12.5C13.5 13.05 13.05 13.5 12.5 13.5H10.5M5.5 13.5H3.5C2.95 13.5 2.5 13.05 2.5 12.5V10.5"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function UndoIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M5.5 4.2L2.7 6.8L5.5 9.4M3.2 6.8H9.8C11.8 6.8 13.3 8.2 13.3 10.1C13.3 11.9 11.8 13.2 9.8 13.2H7.6"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function RedoIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M10.5 4.2L13.3 6.8L10.5 9.4M12.8 6.8H6.2C4.2 6.8 2.7 8.2 2.7 10.1C2.7 11.9 4.2 13.2 6.2 13.2H8.4"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function TrashIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 4.5H13M6 4.5V3.1C6 2.7 6.3 2.4 6.7 2.4H9.3C9.7 2.4 10 2.7 10 3.1V4.5M4.5 4.5L5.1 12.6C5.1 13.1 5.5 13.5 6 13.5H10C10.5 13.5 10.9 13.1 10.9 12.6L11.5 4.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PenIcon({ size = 15 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M11.6 2.4L13.6 4.4L5.6 12.4L2.6 13.4L3.6 10.4L11.6 2.4Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ImageIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="2.2"
        y="2.8"
        width="11.6"
        height="10.4"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <circle cx="5.8" cy="6.2" r="1.1" fill="currentColor" />
      <path
        d="M3 11.4L6.4 8.2L9 10.5L10.8 8.9L13.2 11.4"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function GaugeIcon({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M2.6 11.2A5.8 5.8 0 1 1 13.4 11.2"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path d="M8 9.2L11.1 6.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="8" cy="9.2" r="1.2" fill="currentColor" />
    </svg>
  )
}
