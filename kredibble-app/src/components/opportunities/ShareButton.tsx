import { useState } from 'react';
import { ActivityIndicator, Share, StyleProp, TouchableOpacity, ViewStyle } from 'react-native';
import { Share2 } from 'lucide-react-native';
import { Colors } from '../../constants/design';
import { getShareLink } from '../../lib/api';
import type { Listing } from '../../lib/opportunityListing';
import { canShareListing, shareMessage } from '../../lib/share-listing';
import { useToast } from '../ui/ToastProvider';

/**
 * The share button in a listing's header (GOD-T118). The server makes the link, so an ambassador's carries their referral code and a click on
 * it is credited to them. When the link cannot be made nothing is shared: an ambassador would lose the credit without knowing.
 */
export function ShareButton({ item, style }: { item: Listing; style?: StyleProp<ViewStyle> }) {
  const { showToast } = useToast();
  const [preparing, setPreparing] = useState(false);
  if (!canShareListing(item)) return null;

  const share = async () => {
    if (preparing) return;
    setPreparing(true);
    try {
      const { url } = await getShareLink(String(item.id));
      await Share.share({ message: shareMessage(item, url) });
    } catch {
      showToast('Could not make a link to share. Check your connection and try again.');
    } finally {
      setPreparing(false);
    }
  };

  return (
    <TouchableOpacity onPress={share} disabled={preparing} accessibilityRole="button" accessibilityLabel="Share opportunity" testID="share-listing" style={style}>
      {preparing ? <ActivityIndicator size="small" color={Colors.primary} /> : <Share2 size={18} color={Colors.textMuted} />}
    </TouchableOpacity>
  );
}
