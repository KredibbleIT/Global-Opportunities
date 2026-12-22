import React, { useState, useEffect } from 'react';
import { OpportunityDetail, DetailSection, OverviewSection, InfoRow } from '../../components/opportunities/OpportunityDetail';
import { pictureOf } from '../../components/opportunities/OpportunityCard';
import { Text, TouchableOpacity, Clipboard, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Clock, MapPin, Users } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Colors } from '../../constants/design';
import { getEventById, EventItem } from '../../lib/api';
import { ApplyActions } from '../../components/opportunities/ApplyActions';
import { eventBadge, hasTwoApplyButtons, usesOlderForm, type Listing } from '../../lib/opportunityListing';
import { recordView, viewedByLabel } from '../../lib/views';

export default function EventDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    if (id) recordView(String(id));
  }, [id]);
  const [event, setEvent] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);


  useEffect(() => {
    let isMounted = true;
    if (!id) return;
    getEventById(id)
      .then((data) => {
        if (!isMounted) return;
        setEvent(data);
        setError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(err.message || 'Failed to load event details');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [id]);

  const copyAddressToClipboard = () => {
    if (event?.venueAddress || event?.location) {
      Clipboard.setString(event.venueAddress || event.location);
      Alert.alert('Success', 'Address copied to clipboard!');
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, justifyContent: 'center', alignItems: 'center' }} edges={['top', 'left', 'right', 'bottom']}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={{ marginTop: 12, color: Colors.textMuted, fontSize: 14 }} className="font-sans">Loading event details...</Text>
      </SafeAreaView>
    );
  }

  if (error || !event) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 }} edges={['top', 'left', 'right', 'bottom']}>
        <Text style={{ fontSize: 16, color: Colors.textHeading, fontWeight: '600', marginBottom: 8 }} className="font-sans">
          {error || 'Event not found'}
        </Text>
        <TouchableOpacity
          onPress={() => router.canGoBack() ? router.back() : router.replace('/events')}
          style={{ marginTop: 16, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: Colors.primary, borderRadius: 8 }}
        >
          <Text style={{ color: Colors.white, fontWeight: '600' }} className="font-sans">Go Back</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const item = event as unknown as Listing;
  const badge = eventBadge(item);
  const ended = badge.tone === 'closed';
  const { format, eventStyle } = event as { format?: string; eventStyle?: string };
  const style = format === 'hybrid' ? 'Hybrid' : eventStyle;
  const price = event.price !== undefined && event.price !== '' ? String(event.price) : '';
  const place = [event.venueName, event.venueAddress].filter((v, i, all) => v && all.indexOf(v) === i).join(', ') || event.location;
  const when = event.date && event.date !== 'Upcoming' ? event.date : '';

  return (
    <OpportunityDetail
      id={String(event.id)}
      savedType="events"
      title={event.title}
      organization={event.organizer}
      typeLabel="Event"
      imageUrl={pictureOf(item)}
      facts={[when, event.location, price].filter(Boolean)}
      status={badge}
      viewedBy={viewedByLabel(item.viewersCount)}
      fallbackRoute="/events"
      shareItem={item}
      footerTall={!ended && hasTwoApplyButtons(item)}
      footer={
        usesOlderForm(item) && !ended ? (
          <TouchableOpacity
            onPress={() => router.push({ pathname: '/events/booking', params: { id: event.id } })}
            accessibilityRole="button"
            style={{ backgroundColor: Colors.primary, borderRadius: 14, height: 52, justifyContent: 'center', alignItems: 'center' }}
          >
            <Text style={{ color: Colors.white, fontSize: 15, fontWeight: '700' }} className="font-sans">Get tickets</Text>
          </TouchableOpacity>
        ) : (
          <ApplyActions item={item} websiteLabel="Register on the website" closed={ended} />
        )
      }
    >
      <OverviewSection text={event.description || ''} />

      <DetailSection title="Good to know">
        <InfoRow icon={Clock} label="Duration" value={event.duration} />
        <InfoRow icon={MapPin} label="Format" value={style} />
      </DetailSection>

      <DetailSection title="Location">
        <InfoRow icon={MapPin} value={place} onPress={place ? copyAddressToClipboard : undefined} />
        {!!place && <Text style={{ fontSize: 11, color: Colors.textMuted }} className="font-sans">Tap the address to copy it</Text>}
      </DetailSection>

      <DetailSection title="Organized by">
        <InfoRow icon={Users} value={event.organizer} />
      </DetailSection>
    </OpportunityDetail>
  );
}
