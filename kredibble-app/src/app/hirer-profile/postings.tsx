import React, { useState, useEffect } from 'react';
import { Colors } from '../../constants/design';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Users, Briefcase, Trash2, Plus } from 'lucide-react-native';
import { authStore, PostedOpportunity } from '../../constants/authStore';
import { categoryOfApiType } from '../../constants/opportunityCategories';
import { deleteOpportunity } from '../../lib/api';
import { loadMyPostings } from '../../lib/my-postings';
import { postingReview } from '../../lib/posting-review';
import { PostingStatusPill } from '../../components/opportunities/PostingStatusPill';
import { useToast } from '../../components/ui/ToastProvider';

export default function MyPostingsScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const [opportunities, setOpportunities] = useState<PostedOpportunity[]>(authStore.opportunities);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    loadMyPostings()
      .then(() => { if (isMounted) setFailed(false); })
      .catch((err) => {
        console.warn('Failed to load hirer postings:', err);
        if (isMounted) setFailed(true);
      })
      .finally(() => { if (isMounted) setLoading(false); });
    const unsubscribe = authStore.subscribe(() => {
      if (isMounted) {
        setOpportunities([...authStore.opportunities]);
      }
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [attempt]);

  const goToOpportunity = (opp: PostedOpportunity) => {
    router.push({ pathname: '/opportunities/[id]', params: { id: opp.id } });
  };

  const handleDelete = (opp: PostedOpportunity) => {
    Alert.alert(
      'Delete Posting',
      `Are you sure you want to delete "${opp.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingId(opp.id);
              await deleteOpportunity(opp.id);
              const next = opportunities.filter((o) => o.id !== opp.id);
              setOpportunities(next);
              authStore.setOpportunities(next);
              showToast('Posting deleted successfully', 'success');
            } catch (err: any) {
              showToast(err.message || 'Failed to delete posting', 'info');
            } finally {
              setDeletingId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={20} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} className="font-sans">My Postings</Text>
        <TouchableOpacity
          onPress={() => router.push('/opportunities/create')}
          style={styles.addButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Add a post"
        >
          <Plus size={20} color={Colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={Colors.primary} />
            <Text style={{ marginTop: 12, color: Colors.textMuted, fontSize: 13 }} className="font-sans">
              Loading your postings...
            </Text>
          </View>
        ) : failed && opportunities.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText} className="font-sans">Could not load your postings.</Text>
            <TouchableOpacity style={styles.createButton} onPress={() => { setLoading(true); setAttempt((n) => n + 1); }} activeOpacity={0.8} accessibilityRole="button">
              <Text style={styles.createButtonText} className="font-sans">Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeader} className="font-sans">
                {opportunities.length} posting{opportunities.length === 1 ? '' : 's'}
              </Text>
            </View>

            {opportunities.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle} className="font-sans">No postings yet</Text>
                <Text style={styles.emptyText} className="font-sans">
                  You haven&apos;t posted any opportunities yet.
                </Text>
                <TouchableOpacity
                  style={styles.createButton}
                  onPress={() => router.push('/opportunities/create')}
                  activeOpacity={0.8}
                >
                  <Plus size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.createButtonText} className="font-sans">Post an Opportunity</Text>
                </TouchableOpacity>
              </View>
            ) : (
              opportunities.map((opp) => {
                const isDeleting = deletingId === opp.id;
                const review = postingReview(opp);
                return (
                  <View key={opp.id} style={styles.card}>
                    <View style={styles.cardRow}>
                      <TouchableOpacity
                        onPress={() => goToOpportunity(opp)}
                        activeOpacity={0.8}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                      >
                        <View style={styles.typeIconWrap}>
                          <Briefcase size={18} color={Colors.white} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle} numberOfLines={1} className="font-sans">
                            {opp.title}
                          </Text>
                          <Text style={styles.cardSubtitle} className="font-sans">
                            {[categoryOfApiType(opp.type)?.title ?? opp.type, opp.location].filter(Boolean).join(' • ')}
                          </Text>
                          <View style={styles.applicantsRow}>
                            <Users size={12} color={Colors.textMuted} style={{ marginRight: 4 }} />
                            <Text style={styles.applicantsText} className="font-sans">
                              {opp.applicantsCount} applicant{opp.applicantsCount === 1 ? '' : 's'} • Posted {opp.date}
                            </Text>
                          </View>
                          <View style={{ marginTop: 8 }}>
                            <PostingStatusPill review={review} testID={`posting-status-${opp.id}`} />
                          </View>
                        </View>
                      </TouchableOpacity>

                      <View style={styles.cardActions}>
                        {isDeleting ? (
                          <ActivityIndicator size="small" color={Colors.error} style={{ marginHorizontal: 8 }} />
                        ) : (
                          <TouchableOpacity
                            onPress={() => handleDelete(opp)}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            style={styles.deleteButton}
                            accessibilityRole="button"
                            accessibilityLabel={`Delete ${opp.title}`}
                          >
                            <Trash2 size={16} color={Colors.error} />
                          </TouchableOpacity>
                        )}
                        <ChevronRight size={18} color={Colors.textMuted} />
                      </View>
                    </View>
                    {review.tone === 'rejected' && (
                      // SEC-151: the reviewer's reason and note, and the way back into review.
                      <View style={styles.rejectionBox} testID={`posting-rejection-${opp.id}`}>
                        <Text style={styles.rejectionTitle} className="font-sans">Why it wasn&apos;t approved</Text>
                        <Text style={styles.rejectionReason} className="font-sans">{review.reason}</Text>
                        {review.note ? (
                          <Text style={styles.rejectionNote} className="font-sans">&ldquo;{review.note}&rdquo;</Text>
                        ) : null}
                        <TouchableOpacity
                          onPress={() => router.push({ pathname: '/opportunities/create', params: { editId: opp.id } })}
                          style={styles.resubmitButton}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityHint="Your changes go back to the Desk for review"
                        >
                          <Text style={styles.resubmitText} className="font-sans">Edit and resubmit</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F7F9' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12,
  },
  backButton: {
    width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#E5E6F2',
    backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center',
  },
  addButton: {
    width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#E5E6F2',
    backgroundColor: Colors.primaryTransparent, justifyContent: 'center', alignItems: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '600', color: '#1A1A1A' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
  sectionHeaderRow: { marginBottom: 12 },
  sectionHeader: { fontSize: 13, color: Colors.textMuted, fontWeight: '500' },
  emptyState: { paddingVertical: 48, alignItems: 'center' },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: '#1A1A1A', marginBottom: 6 },
  emptyText: { fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginBottom: 20 },
  createButton: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12,
  },
  createButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: '#E5E6F2', marginBottom: 12,
  },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  rejectionBox: {
    marginTop: 12, padding: 12, borderRadius: 12,
    backgroundColor: '#FEF3F2', borderWidth: 1, borderColor: '#FECDCA',
  },
  rejectionTitle: { fontSize: 12, fontWeight: '600', color: '#B42318' },
  rejectionReason: { fontSize: 13, color: '#1A1A1A', marginTop: 4 },
  rejectionNote: { fontSize: 13, color: '#4B4B5C', marginTop: 4 },
  resubmitButton: {
    alignSelf: 'flex-start', marginTop: 10, minHeight: 44, justifyContent: 'center',
    paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FECDCA',
  },
  resubmitText: { fontSize: 13, fontWeight: '600', color: '#B42318' },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteButton: { padding: 4 },
  typeIconWrap: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: Colors.primary,
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  cardTitle: { fontSize: 14, fontWeight: 'bold', color: '#1A1A1A' },
  cardSubtitle: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  applicantsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  applicantsText: { fontSize: 11, color: Colors.textMuted },
});
