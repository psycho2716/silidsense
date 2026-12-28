import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName = 'rooms' | 'scan' | 'phone' | 'dashboard' | 'alerts' | 'people' | 'eye' | 'eyeOff' | 'signOut' | 'book' | 'device';

/** Small line icons for the tab bars (no icon font needed). */
export function TabIcon({ name, color, size = 24 }: { name: IconName; color: ColorValue; size?: number }) {
  const p = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'eye' && (<><Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" {...p} /><Circle cx="12" cy="12" r="3" {...p} /></>)}
      {name === 'eyeOff' && (<><Path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.5 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" {...p} /><Path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" {...p} /></>)}
      {name === 'signOut' && (<><Path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" {...p} /><Path d="M10 17l-5-5 5-5M5 12h11" {...p} /></>)}
      {name === 'rooms' && (<><Path d="M3 11l9-7 9 7" {...p} /><Path d="M5 10v10h14V10" {...p} /><Path d="M12 13v4" {...p} /></>)}
      {name === 'scan' && (<><Path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" {...p} /><Rect x="8" y="8" width="8" height="8" rx="1" {...p} /></>)}
      {name === 'phone' && (<><Rect x="7" y="2" width="10" height="20" rx="2" {...p} /><Path d="M11 18h2" {...p} /></>)}
      {name === 'dashboard' && (<><Path d="M12 3a6 6 0 0 0-3 11.2V20h6v-5.8A6 6 0 0 0 12 3z" {...p} /><Path d="M12 8v4" {...p} /></>)}
      {name === 'alerts' && (<><Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" {...p} /><Path d="M10 21h4" {...p} /></>)}
      {name === 'people' && (<><Circle cx="9" cy="8" r="3" {...p} /><Path d="M3 20a6 6 0 0 1 12 0" {...p} /><Path d="M16 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.6" {...p} /></>)}
      {name === 'device' && (<><Rect x="5" y="3" width="14" height="18" rx="2" {...p} /><Rect x="8" y="6" width="8" height="5" rx="1" {...p} /><Path d="M9 15h.01M12 15h.01M15 15h.01M9 18h6" {...p} /></>)}
      {name === 'book' && (<><Path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" {...p} /><Path d="M4 21V5M8 7h7M8 11h7" {...p} /></>)}
    </Svg>
  );
}
