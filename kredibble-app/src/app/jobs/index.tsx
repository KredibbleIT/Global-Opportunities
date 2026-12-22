import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Colors } from '../../constants/design';
import { listingCoverOf } from '../../lib/listing-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, SlidersHorizontal, Search } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { getOpportunitiesOfTypes } from '../../lib/api';
import { viewedByLabel } from '../../lib/views';
import { OpportunityCard, pictureOf } from '../../components/opportunities/OpportunityCard';

// ─── Shared job data ──────────────────────────────────────────────────────────

// ─── Types & Components ─────────────────────────────────────────────────────────

export type Job = {
  id: string;
  title: string;
  location: string;
  company: string;
  logoColor?: string;
  initial?: string;
  imageUri?: string | null;
  description: string;
  viewed?: string;
  /** 'internships' for an internship; anything else is a job. */
  kind?: string;
  jobType?: string;
  imageUrl?: string | null;
};

const JOB_TYPE_LABELS: Record<string, string> = { 'full-time': 'Full-time', 'part-time': 'Part-time', contract: 'Contract', internship: 'Internship', freelance: 'Freelance' };

/** Where the job is and what kind of job it is, for the card's facts line. */
export const jobFacts = (job: Pick<Job, 'location' | 'jobType'>): string[] => {
  const kind = job.jobType ? JOB_TYPE_LABELS[job.jobType.toLowerCase()] ?? job.jobType : '';
  return [[job.location, kind].filter(Boolean).join(' · ')];
};

export const JobCard = ({ job, onPress }: { job: Job; onPress: () => void }) => (
  <OpportunityCard
    id={job.id}
    savedType={job.kind === 'internships' ? 'internships' : 'jobs'}
    title={job.title}
    organization={job.company}
    typeLabel={job.kind === 'internships' ? 'Internship' : 'Job'}
    imageUrl={job.imageUrl}
    facts={jobFacts(job)}
    viewedBy={job.viewed}
    onPress={onPress}
  />
);

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function JobsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ filterCount?: string; query?: string }>();
  const filterCount = parseInt(params.filterCount ?? '0', 10);
  
  const [liveJobs, setLiveJobs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const fetchJobs = async () => {
      setIsLoading(true);
      try {
        const data = await getOpportunitiesOfTypes(['jobs', 'internships'], params.query as string | undefined);
        setLiveJobs(data);
      } catch (err) {
        console.error("Failed to fetch jobs:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchJobs();
  }, [params.query]);

  const displayJobs: Job[] = liveJobs.map(j => ({
    id: j.id,
    title: j.title,
    location: j.location || 'Remote',
    company: j.company || 'Company',
    logoColor: j.logoColor || Colors.primary,
    initial: (j.company || 'J').charAt(0).toUpperCase(),
    imageUri: listingCoverOf(j),
    description: j.description || '',
    viewed: viewedByLabel(j.viewersCount),
    kind: /^internship/i.test(String(j.type)) ? 'internships' : 'jobs',
    jobType: j.jobType || j.employmentType || '',
    imageUrl: pictureOf(j),
  }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F7F7F9' }} edges={['top', 'left', 'right', 'bottom']}>
      {/* Header — no filter icon here */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/opportunities')} style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#E5E6F2', backgroundColor: '#FFFFFF', justifyContent: 'center', alignItems: 'center' }}>
          <ChevronLeft size={20} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#1A1A1A' }} className="font-sans">
          Jobs
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {/* Search bar: left tap → search, right sliders → filter */}
        <View
          style={{
            flexDirection: 'row', alignItems: 'center',
            backgroundColor: '#FFFFFF', borderRadius: 15,
            paddingHorizontal: 16, height: 50, marginBottom: 20,
          }}
        >
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push('/jobs/search' as any)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
          >
            <Search size={18} color="#A1A1AA" style={{ marginRight: 10 }} />
            <Text style={{ fontSize: 14, color: params.query ? '#1A1A1A' : '#A1A1AA' }} className="font-sans">
              {params.query || 'Browse for jobs'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => router.push('/jobs/filter' as any)}>
            <View>
              <SlidersHorizontal size={18} color={Colors.primary} />
              {filterCount > 0 && (
                <View style={{
                  position: 'absolute', top: -5, right: -5,
                  backgroundColor: Colors.primary, borderRadius: 9999,
                  width: 14, height: 14, justifyContent: 'center', alignItems: 'center',
                }}>
                  <Text style={{ color: '#FFF', fontSize: 8, fontWeight: 'bold' }}>{filterCount}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        </View>

        {/* Job cards */}
        {isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <Text style={{ color: '#8A8D9F', fontSize: 14 }} className="font-sans">Loading jobs...</Text>
          </View>
        ) : displayJobs.length > 0 ? (
          displayJobs.map(job => (
            <JobCard
              key={job.id}
              job={job}
              onPress={() => router.push({ pathname: '/jobs/[id]', params: { id: job.id } })}
            />
          ))
        ) : (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <Text style={{ color: '#8A8D9F', fontSize: 14 }} className="font-sans">No jobs available at the moment.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
