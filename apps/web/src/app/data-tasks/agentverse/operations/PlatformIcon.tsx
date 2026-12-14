import type { OpsView } from "@datafoundry/contracts";
import { LayoutDashboard } from "lucide-react";

export function PlatformIcon({platform, size = 16}: {platform: OpsView; size?: number}) {
  if (platform === "overview") return <LayoutDashboard size={size} aria-hidden/>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {platform === "amazon" && <>
        <text x="11.5" y="15.5" fontFamily="Georgia, serif" fontWeight="bold" fontSize="23" textAnchor="middle" fill="#252a32">a</text>
        <path d="M2.5 17Q11.8 24 21 17M17 17l4-1-.6 4" stroke="#ea870d" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"/>
      </>}
      {platform === "tiktok" && <>
        <rect width="24" height="24" rx="6" fill="#171519"/>
        <path d="M14 4v11a4 4 0 1 1-4-4m4-7q.6 5 6 5" stroke="#25efe9" strokeWidth="3.3" transform="translate(-.8 -.5)"/>
        <path d="M14 4v11a4 4 0 1 1-4-4m4-7q.6 5 6 5" stroke="#ff3762" strokeWidth="3.3" transform="translate(.7 .7)"/>
        <path d="M14 4v11a4 4 0 1 1-4-4m4-7q.6 5 6 5" stroke="white" strokeWidth="2.6"/>
      </>}
      {platform === "temu" && <>
        <rect width="24" height="24" rx="6" fill="#f47013"/>
        <path d="M5 7h14M12 7v11" stroke="white" strokeWidth="3.2" strokeLinecap="round"/>
      </>}
      {platform === "shopify" && <>
        <path d="M8 9C8 0 16-1 16 9" stroke="#70a133" strokeWidth="2"/>
        <path d="M5 7l13-2 3 16L3 23z" fill="#79af38"/>
        <text x="12" y="19" textAnchor="middle" fontSize="15" fontWeight="bold" fontStyle="italic" fill="white">S</text>
      </>}
    </svg>
  );
}
