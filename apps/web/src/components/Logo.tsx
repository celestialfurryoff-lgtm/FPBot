import { useId } from "react";

export function Logo({ size = 46 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Mochi"
      role="img"
    >
      <defs>
        <linearGradient id={`${id}-head`} x1="14" y1="12" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F5B7C8" />
          <stop offset="1" stopColor="#E07C9C" />
        </linearGradient>
        <linearGradient id={`${id}-ear`} x1="12" y1="6" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F9DCE5" />
          <stop offset="1" stopColor="#F3B9CC" />
        </linearGradient>
      </defs>
      <path d="M13 28.5 17.5 7 33 19Z" fill={`url(#${id}-ear)`} stroke="#FFF9F4" strokeWidth="3" strokeLinejoin="round" />
      <path d="M51 28.5 46.5 7 31 19Z" fill={`url(#${id}-ear)`} stroke="#FFF9F4" strokeWidth="3" strokeLinejoin="round" />
      <path d="M21 16.5 23 9.5 29 15Z" fill="#EFA7BE" />
      <path d="M43 16.5 41 9.5 35 15Z" fill="#EFA7BE" />
      <circle cx="32" cy="37" r="21" fill={`url(#${id}-head)`} />
      <circle cx="24.5" cy="35" r="3" fill="#3B2B35" />
      <circle cx="39.5" cy="35" r="3" fill="#3B2B35" />
      <circle cx="25.5" cy="34" r="1" fill="#FFF9F4" />
      <circle cx="40.5" cy="34" r="1" fill="#FFF9F4" />
      <ellipse cx="32" cy="43.5" rx="8.5" ry="6.5" fill="#FFF4F0" opacity="0.85" />
      <path d="M29.5 41.5 Q32 44 34.5 41.5" stroke="#8C5265" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M32 43.5 V46" stroke="#8C5265" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M27 46.5 Q32 50 37 46.5" stroke="#8C5265" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M9 37 H15 M9 43 H15" stroke="#FFF9F4" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      <path d="M55 37 H49 M55 43 H49" stroke="#FFF9F4" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
    </svg>
  );
}
