import { useState } from 'react';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import { BadgeCheck, ChevronRight } from 'lucide-react-native';
import { Colors, Radius } from '../../constants/design';
import type { Applicant } from '../../constants/authStore';
import { applicantSummary, type ApplicantProfile } from '../../lib/applicant-profiles';

const STAGES: { value: Applicant['status']; label: string }[] = [
  { value: 'Shortlisted', label: 'Shortlisted' },
  { value: 'Interviewing', label: 'Interview' },
  { value: 'Offered', label: 'Offered' },
];

type ApplicantCardProps = {
  applicant: Applicant;
  profile: ApplicantProfile;
  onOpen: () => void;
  onStage: (stage: Applicant['status']) => void;
};

/** One person who applied to an employer's post: who they are (from their own profile), their note, and the stage they are at. */
export function ApplicantCard({ applicant, profile, onOpen, onStage }: ApplicantCardProps) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const { name, detail, image, verified } = applicantSummary(applicant, profile);
  const note = applicant.coverLetter?.trim();
  return (
    <View testID={`applicant-${applicant.id}`} style={{ backgroundColor: Colors.bgCard, borderRadius: Radius.card, padding: 16, borderWidth: 1, borderColor: Colors.borderDefault }}>
      <TouchableOpacity
        onPress={onOpen}
        disabled={!profile}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${name}${verified ? ', verified' : ''}${detail ? `, ${detail}` : ''}`}
        accessibilityHint="Opens their profile"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        {image && image !== failedImage ? (
          <Image source={{ uri: image }} onError={() => setFailedImage(image)} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.bgAlt }} />
        ) : (
          <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.primaryTransparent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: Colors.primary }}>{profile === undefined ? '' : name.charAt(0).toUpperCase()}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, fontWeight: '600', color: Colors.textBody }} className="font-sans">{name}</Text>
            {verified && <BadgeCheck size={16} color={Colors.success} />}
          </View>
          {!!detail && <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 18, color: Colors.textMuted, marginTop: 2 }} className="font-sans">{detail}</Text>}
        </View>
        {!!profile && <ChevronRight size={18} color={Colors.textMuted} />}
      </TouchableOpacity>

      {!!note && (
        <View style={{ marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: Colors.bgAlt }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: Colors.textMuted, marginBottom: 2 }} className="font-sans">Their note</Text>
          <Text style={{ fontSize: 13, lineHeight: 19, color: Colors.textBody }} className="font-sans">{note}</Text>
        </View>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {STAGES.map(({ value, label }) => {
          const isActive = applicant.status === value;
          return (
            <TouchableOpacity
              key={value}
              onPress={() => onStage(value)}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, backgroundColor: isActive ? Colors.primary : Colors.bgAlt }}
            >
              <Text style={{ fontSize: 13, fontWeight: '500', color: isActive ? Colors.white : Colors.textMuted }} className="font-sans">{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
