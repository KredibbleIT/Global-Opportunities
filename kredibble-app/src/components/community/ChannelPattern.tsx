import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, G, Path, Pattern, Rect } from 'react-native-svg';
import { Colors } from '../../constants/design';

/**
 * The channel screen's wallpaper, like WhatsApp's doodle background: small line drawings from the app's own world (a briefcase, a
 * graduation cap, a globe, a light bulb, a paper plane, a star) tiled across the screen, faint enough that text on top stays easy to read.
 */

const STROKE = { stroke: Colors.primary, strokeWidth: 1.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };

/** One 24 × 24 drawing at (x, y), turned by `angle` degrees. */
const Doodle = ({ x, y, angle, children }: { x: number; y: number; angle: number; children: React.ReactNode }) => (
  <G transform={`translate(${x} ${y}) rotate(${angle} 12 12)`} {...STROKE}>{children}</G>
);

function ChannelPatternImpl() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
      <Defs>
        <Pattern id="channel-doodles" patternUnits="userSpaceOnUse" width={168} height={168}>
          {/* Briefcase */}
          <Doodle x={14} y={12} angle={-12}>
            <Rect x={2} y={7} width={20} height={14} rx={2} />
            <Path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
          </Doodle>
          {/* Graduation cap */}
          <Doodle x={98} y={20} angle={10}>
            <Path d="M22 10 12 5 2 10l10 5 10-5z" />
            <Path d="M6 12v5c3 3 9 3 12 0v-5" />
          </Doodle>
          {/* Globe */}
          <Doodle x={56} y={66} angle={0}>
            <Circle cx={12} cy={12} r={10} />
            <Path d="M2 12h20" />
            <Path d="M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z" />
          </Doodle>
          {/* Light bulb */}
          <Doodle x={132} y={78} angle={14}>
            <Path d="M9 18h6" />
            <Path d="M10 22h4" />
            <Path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />
          </Doodle>
          {/* Paper plane */}
          <Doodle x={10} y={118} angle={-8}>
            <Path d="M22 2 11 13" />
            <Path d="M22 2 15 22l-4-9-9-4z" />
          </Doodle>
          {/* Star */}
          <Doodle x={96} y={128} angle={18}>
            <Path d="M12 2l3 6.5 7 .9-5.2 4.8 1.4 7L12 17.8 5.8 21.2l1.4-7L2 9.4l7-.9z" />
          </Doodle>
          {/* Small dots in between */}
          <Circle cx={80} cy={8} r={1.6} fill={Colors.primary} />
          <Circle cx={30} cy={84} r={1.6} fill={Colors.primary} />
          <Circle cx={150} cy={150} r={1.6} fill={Colors.primary} />
          <Circle cx={60} cy={150} r={1.2} fill={Colors.primary} />
        </Pattern>
      </Defs>
      <Rect x={0} y={0} width="100%" height="100%" fill="url(#channel-doodles)" opacity={0.07} />
    </Svg>
  );
}

/** Drawn once: it never changes, so new posts and reactions do not redraw it. */
export const ChannelPattern = memo(ChannelPatternImpl);
