import { Text, View } from 'react-native';
import { Colors } from '../../constants/design';
import type { PostingReview, PostingReviewTone } from '../../lib/posting-review';

const TONES: Record<PostingReviewTone, { bg: string; fg: string }> = {
  live: { bg: Colors.successTint, fg: Colors.success },
  review: { bg: Colors.warningTint, fg: Colors.warning },
  rejected: { bg: Colors.errorTint, fg: Colors.error },
};

/** SEC-151: where an employer's post stands in the Desk's review, as a word on a tinted pill (never colour alone). */
export function PostingStatusPill({ review, testID }: { review: PostingReview; testID?: string }) {
  const tone = TONES[review.tone];
  return (
    <View testID={testID} style={{ alignSelf: 'flex-start', backgroundColor: tone.bg, borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: tone.fg }} className="font-sans">{review.label}</Text>
    </View>
  );
}
