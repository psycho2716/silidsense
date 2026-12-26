import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName = 'rooms' | 'scan' | 'phone' | 'dashboard' | 'alerts' | 'people';

/** Small line icons for the tab bars (no icon font needed). */
export function TabIcon({ name, color, size = 24 }: { name: IconName; color: ColorValue; size?: number }) {
  const p = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'rooms' && (<><Path d="M3 11l9-7 9 7" {...p} /><Path d="M5 10v10h14V10" {...p} /><Path d="M12 13v4" {...p} /></>)}
      {name === 'scan' && (<><Path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" {...p} /><Rect x="8" y="8" width="8" height="8" rx="1" {...p} /></>)}
      {name === 'phone' && (<><Rect x="7" y="2" width="10" height="20" rx="2" {...p} /><Path d="M11 18h2" {...p} /></>)}
      {name === 'dashboard' && (<><Path d="M12 3a6 6 0 0 0-3 11.2V20h6v-5.8A6 6 0 0 0 12 3z" {...p} /><Path d="M12 8v4" {...p} /></>)}
      {name === 'alerts' && (<><Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" {...p} /><Path d="M10 21h4" {...p} /></>)}
      {name === 'people' && (<><Circle cx="9" cy="8" r="3" {...p} /><Path d="M3 20a6 6 0 0 1 12 0" {...p} /><Path d="M16 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.6" {...p} /></>)}
    </Svg>
  );
}
