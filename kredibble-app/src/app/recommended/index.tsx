import React, { useState, useEffect } from 'react';
import { Colors } from '../../constants/design';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, Sparkles } from 'lucide-react-native';
import { useRouter } from 'expo-router';

import { getOpportunitiesOfTypes } from '../../lib/api';
import { ListingCard } from '../../components/opportunities/ListingCard';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { stillOpen } from '../../lib/listing-card';
import type { Listing } from '../../lib/opportunityListing';
import { byMatch, useMatches } from '../../lib/matches';

export default function RecommendedScreen() {
  const router = useRouter();
  const [items, setItems] = useState<(Listing & { id: string })[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const { status, scores } = useMatches();
  const matched = status === 'ready' && Object.keys(scores).length > 0;
  const banner = matched
    ? 'Listings that match your CV are shown first.'
    : status === 'ready'
      ? 'Nothing matches your CV closely yet. Here are recent listings.'
      : status === 'unreadable'
        ? 'We could not read your CV. Upload a PDF with selectable text to see match scores.'
        : 'Upload your CV to see how well each listing matches you. Tap here.';

  useEffect(() => {
    let isMounted = true;
    getOpportunitiesOfTypes(['jobs', 'internships'])
      .then((data) => {
        if (!isMounted) return;
        setItems(stillOpen(data, 'jobs') as (Listing & { id: string })[]);
        setState('ready');
      })
      .catch(() => { if (isMounted) setState('failed'); });

    return () => {
      isMounted = false;
    };
  }, [attempt]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} 
          onPress={() => router.back()}
          style={styles.backButton}
          activeOpacity={0.7}
        >
          <ChevronLeft size={20} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} className="font-sans">Recommended for you</Text>
        <View style={{ width: 40 }} />
      </View>

      <TouchableOpacity
        style={styles.infoBanner}
        activeOpacity={0.8}
        disabled={status === 'ready'}
        accessibilityRole={status === 'ready' ? undefined : 'button'}
        onPress={() => router.push({ pathname: '/profile/complete-step', params: { step: 'cv' } } as any)}
      >
        <Sparkles size={16} color={Colors.success} />
        <Text style={styles.infoText} className="font-sans">
          {banner}
        </Text>
      </TouchableOpacity>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {state === 'loading' ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
        ) : state === 'failed' ? (
          <LoadFailed what="your recommendations" onRetry={() => { setState('loading'); setAttempt((n) => n + 1); }} />
        ) : items.length === 0 ? (
          <Text style={{ color: Colors.textMuted, fontSize: 14, textAlign: 'center', paddingVertical: 40 }} className="font-sans">No recommendations available at the moment.</Text>
        ) : (
          byMatch(items, scores).slice(0, 6).map((item) => <ListingCard key={item.id} item={item} categoryKey="jobs" />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F7F9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: '#E5E6F2',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1A1A1A',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    marginHorizontal: 20,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    gap: 8,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: Colors.success,
    fontWeight: '500',
    lineHeight: 16,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
});
