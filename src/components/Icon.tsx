import type { CSSProperties, ReactNode } from "react";

export type IconName =
  | "home"
  | "wallet"
  | "draws"
  | "scan"
  | "settings"
  | "close"
  | "camera"
  | "gallery"
  | "edit"
  | "trash"
  | "plus"
  | "minus"
  | "refresh"
  | "check"
  | "clock"
  | "chevronRight"
  | "info"
  | "shield"
  | "download"
  | "upload"
  | "bell"
  | "sparkle"
  | "arrowLeft"
  | "copy"
  | "alert"
  | "ticket"
  | "external";

const PATHS: Record<IconName, ReactNode> = {
  home: (
    <>
      <path d="M3.5 10.8 12 3.8l8.5 7" />
      <path d="M5.5 9.4v9.9a1.2 1.2 0 0 0 1.2 1.2h3.1v-5.6h4.4v5.6h3.1a1.2 1.2 0 0 0 1.2-1.2V9.4" />
    </>
  ),
  wallet: (
    <>
      <path d="M4 7.2V6a2 2 0 0 1 2-2h11.5v3.2" />
      <path d="M4 7.2h15.2A1.8 1.8 0 0 1 21 9v8.8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.2Z" />
      <path d="M21 12h-4.4a2 2 0 0 0 0 4H21" />
      <circle cx="16.8" cy="14" r=".7" fill="currentColor" stroke="none" />
    </>
  ),
  draws: (
    <>
      <path d="M4.5 20V10.5M9.5 20V4.5M14.5 20v-7M19.5 20V7.5" />
      <path d="M2.8 20.2h18.4" />
    </>
  ),
  scan: (
    <>
      <path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
      <path d="M4.8 12h14.4" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  camera: (
    <>
      <path d="M4 8.5h3l1.5-2.4h7L17 8.5h3a1.5 1.5 0 0 1 1.5 1.5v8a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-8A1.5 1.5 0 0 1 4 8.5Z" />
      <circle cx="12" cy="13.5" r="3.6" />
    </>
  ),
  gallery: (
    <>
      <rect x="3.2" y="4.2" width="17.6" height="15.6" rx="2.4" />
      <circle cx="8.4" cy="9.2" r="1.4" />
      <path d="m4.2 17 4.7-4.6 3.2 3 2.5-2.3 5.3 5" />
    </>
  ),
  edit: (
    <>
      <path d="m14.8 5.2 4 4M5 19l1-4.3L16.6 4.1a1.6 1.6 0 0 1 2.3 0l1 1a1.6 1.6 0 0 1 0 2.3L9.3 18 5 19Z" />
      <path d="M12.5 8.2 15.8 11.5" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15M9.3 7V4.8h5.4V7M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
      <path d="M10.2 11v5.5M13.8 11v5.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  refresh: (
    <>
      <path d="M19.6 9.2A8 8 0 1 0 20 14" />
      <path d="M19.8 4.5v4.9h-4.9" />
    </>
  ),
  check: <path d="m4.8 12.6 4.6 4.6L19.4 7" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 7.4V12l3.2 2.1" />
    </>
  ),
  chevronRight: <path d="m9 5.5 6.5 6.5L9 18.5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.2" />
      <circle cx="12" cy="7.7" r=".8" fill="currentColor" stroke="none" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.2 19.2 6v5.6c0 4.2-2.8 7.4-7.2 9.2-4.4-1.8-7.2-5-7.2-9.2V6L12 3.2Z" />
      <path d="m8.8 12.2 2.2 2.2 4.2-4.5" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11M7.6 10.8 12 15.2l4.4-4.4M4.5 19.5h15" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15.5v-11M7.6 8.7 12 4.3l4.4 4.4M4.5 19.5h15" />
    </>
  ),
  bell: (
    <>
      <path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.5 2H4.7l1.5-2Z" />
      <path d="M10 20.2h4" />
    </>
  ),
  sparkle: (
    <>
      <path d="M11 3.8c.5 4.3 2 6 6.4 6.5-4.4.5-5.9 2.2-6.4 6.5-.5-4.3-2-6-6.4-6.5 4.4-.5 5.9-2.2 6.4-6.5Z" />
      <path d="M18.2 14.5c.2 2 .9 2.7 2.9 3-2 .2-2.7.9-2.9 3-.2-2.1-.9-2.8-2.9-3 2-.3 2.7-1 2.9-3Z" />
    </>
  ),
  arrowLeft: <path d="M19 12H5M10.5 6.5 5 12l5.5 5.5" />,
  copy: (
    <>
      <rect x="8.3" y="8.3" width="11.2" height="11.2" rx="2" />
      <path d="M15.7 8.3V6.5a2 2 0 0 0-2-2H6.5a2 2 0 0 0-2 2v7.2a2 2 0 0 0 2 2h1.8" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.8 21 19.6H3L12 3.8Z" />
      <path d="M12 9.5v4.6" />
      <circle cx="12" cy="16.8" r=".8" fill="currentColor" stroke="none" />
    </>
  ),
  ticket: (
    <>
      <path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.2a2.8 2.8 0 0 0 0 5.6V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.2a2.8 2.8 0 0 0 0-5.6V7Z" />
      <path d="M14.6 8v2M14.6 13.8V16.5" strokeDasharray="1 3.5" />
    </>
  ),
  external: (
    <>
      <path d="M13 5h6v6M19 5l-8.2 8.2M10 7H6.5A1.5 1.5 0 0 0 5 8.5v9A1.5 1.5 0 0 0 6.5 19h9a1.5 1.5 0 0 0 1.5-1.5V14" />
    </>
  ),
};

interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
  strokeWidth?: number;
  title?: string;
}

export function Icon({ name, size = 22, className, style, strokeWidth = 1.8, title }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {PATHS[name]}
    </svg>
  );
}
