import { Text, TouchableOpacity, View } from 'react-native';
import { Colors } from '../../constants/design';

/** What a list shows when it could not be loaded: says so (never "there is nothing here") and offers to try again. */
export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32 }}>
      <Text style={{ fontSize: 14, lineHeight: 20, color: Colors.textMuted, textAlign: 'center' }} className="font-sans">
        {`We could not load ${what}. Check your connection.`}
      </Text>
      <TouchableOpacity onPress={onRetry} accessibilityRole="button" testID="load-retry" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 20 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: Colors.primary }} className="font-sans">Try again</Text>
      </TouchableOpacity>
    </View>
  );
}
