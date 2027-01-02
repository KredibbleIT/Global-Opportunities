import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Colors } from '../../constants/design';
import { getOpportunityCategory } from '../../constants/opportunityCategories';
import { getEvents, getGrants, getOpportunitiesOfTypes } from '../../lib/api';
import { categoryFilterCount, categoryFilters, EMPTY_CATEGORY_FILTERS, type CategoryFilterState } from '../../lib/categoryFilterStore';
import { bySoonest, matchesQuery, stillOpen } from '../../lib/listing-card';
import { project101First } from '../../lib/project-101';
import { facetValues, isClosingSoon, matchesFacets, placeOf, type Listing } from '../../lib/opportunityListing';
import { LoadFailed } from '../ui/LoadFailed';
import { ListingCard } from './ListingCard';

type QuickFilter = 'all' | 'soon' | 'online' | 'in-person' | 'hybrid';
const QUICK_FILTERS: { value: QuickFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'soon', label: 'Closing soon' },
  { value: 'online', label: 'Online' },
  { value: 'in-person', label: 'In person' },
  { value: 'hybrid', label: 'Hybrid' },
];

/** Loads a category's listings. Events and funding also have an older collection of their own on the server. */
const loadCategory = (key: string, apiTypes: string[]): Promise<Listing[]> =>
  key === 'events' ? getEvents() : key === 'funding' ? getGrants() : getOpportunitiesOfTypes(apiTypes);

const matchesFilter = (item: Listing, filter: QuickFilter): boolean => {
  if (filter === 'all') return true;
  if (filter === 'soon') return isClosingSoon(item);
  return item.format === filter;
};

/**
 * The list of one opportunity category, the same for all eight: a search box that narrows as you type, quick choices, the filter page, then cards with
 * the soonest closing first and closed ones last.
 */
export function CategoryList({ categoryKey: key, from101 = false }: { categoryKey: string; /** Opened from the "101 Training Sessions" ad (lib/project-101.ts). */ from101?: boolean }) {
  const router = useRouter();
  const category = getOpportunityCategory(key);
  const [items, setItems] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<QuickFilter>('all');
  // The filters chosen on the filter page (kept in categoryFilterStore); read again each time this screen comes into view.
  const [filters, setFilters] = useState<CategoryFilterState>(EMPTY_CATEGORY_FILTERS);
  useFocusEffect(
    useCallback(() => {
      setFilters(categoryFilters.get(key));
    }, [key]),
  );

  useEffect(() => {
    if (!category) return;
    let active = true;
    loadCategory(category.key, category.apiTypes)
      .then((data) => { if (active) { setItems(data); setFailed(false); } })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [category, attempt]);

  const location = filters.location.trim().toLowerCase();
  const shown = useMemo(
    () =>
      bySoonest(
        items
          .filter((item) => matchesFilter(item, filter) && matchesQuery(item, query) && matchesFacets(item, filters.selection, filters.certificateOnly))
          .filter((item) => !location || (placeOf(item) ?? '').toLowerCase().includes(location)),
        key,
      ),
    [items, filter, query, filters, location, key],
  );
  const { items: ordered, hasSessions } = useMemo(() => (from101 ? project101First(shown, key) : { items: shown, hasSessions: false }), [shown, key, from101]);
  const openCount = stillOpen(shown, key).length;
  const activeFilters = categoryFilterCount(filters);
  const resetFilters = () => {
    categoryFilters.reset(key);
    setFilters(EMPTY_CATEGORY_FILTERS);
  };
  // The filter page offers the values this category's listings really have.
  const openFilters = () => {
    const options: Record<string, string[]> = {};
    for (const field of category?.list.facets ?? []) options[field] = facetValues(items, field);
    categoryFilters.setOptions(key, options);
    router.push({ pathname: '/opportunities/filter', params: { key } } as any);
  };
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/opportunities' as any));
  const noun = category?.list.noun ?? 'listing';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.bgScreen }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <TouchableOpacity
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: Colors.borderDefault, backgroundColor: Colors.white, justifyContent: 'center', alignItems: 'center' }}
        >
          <ChevronLeft size={20} color={Colors.textHeading} />
        </TouchableOpacity>
        <Text numberOfLines={2} style={{ flex: 1, textAlign: 'center', fontSize: 16, lineHeight: 21, fontWeight: '600', color: Colors.textHeading, paddingHorizontal: 8 }} className="font-sans">
          {category?.title ?? 'Opportunities'}
        </Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Search */}
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, borderRadius: 15, paddingHorizontal: 16, height: 50, marginBottom: 14 }}>
          <Search size={18} color={Colors.textPlaceholder} style={{ marginRight: 10 }} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={category?.list.placeholder ?? 'Search'}
            placeholderTextColor={Colors.textPlaceholder}
            accessibilityLabel={category?.list.placeholder ?? "Search"}
            style={{ flex: 1, fontSize: 14, color: Colors.textHeading }}
            className="font-sans"
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} style={{ marginRight: 14 }}>
              <X size={16} color={Colors.textPlaceholder} />
            </TouchableOpacity>
          )}
          {category && (
            <TouchableOpacity onPress={openFilters} accessibilityRole="button" accessibilityLabel={activeFilters > 0 ? `Filters, ${activeFilters} on` : 'Filters'} hitSlop={14}>
              <View>
                <SlidersHorizontal size={18} color={Colors.primary} />
                {activeFilters > 0 && (
                  <View style={{ position: 'absolute', top: -9, right: -9, backgroundColor: Colors.primary, borderRadius: 9999, minWidth: 18, height: 18, paddingHorizontal: 4, justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={{ color: Colors.white, fontSize: 11, fontWeight: 'bold' }}>{activeFilters}</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          )}
        </View>

        {from101 && !loading && !failed && !hasSessions && (
          <View style={{ backgroundColor: Colors.white, borderRadius: 16, borderWidth: 1, borderColor: Colors.purple200, padding: 12, marginBottom: 14, gap: 2 }}>
            <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: '600', color: Colors.textHeading }} className="font-sans">101 Training Sessions are on the way</Text>
            <Text style={{ fontSize: 13, lineHeight: 18, color: Colors.textMuted }} className="font-sans">They will appear at the top of this list.</Text>
          </View>
        )}

        {/* Quick filters */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
          {QUICK_FILTERS.map((entry) => {
            const active = filter === entry.value;
            return (
              <TouchableOpacity
                key={entry.value}
                onPress={() => setFilter(entry.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  paddingHorizontal: 16, height: 40, borderRadius: 20, justifyContent: 'center',
                  backgroundColor: active ? Colors.primary : Colors.bgCard,
                  borderWidth: 1, borderColor: active ? Colors.primary : Colors.borderDefault,
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '600', color: active ? Colors.white : Colors.textMuted }} className="font-sans">{entry.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading && <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />}

        {!loading && failed && (
          <LoadFailed what={`the ${noun}s`} onRetry={() => { setLoading(true); setAttempt((n) => n + 1); }} />
        )}

        {!loading && !failed && items.length === 0 && (
          <Text style={{ textAlign: 'center', color: Colors.textMuted, paddingVertical: 40 }} className="font-sans">
            No {noun}s are listed yet. Check back soon.
          </Text>
        )}

        {!loading && !failed && items.length > 0 && (
          <>
            <Text style={{ fontSize: 12, color: Colors.textMuted, marginBottom: 12 }} className="font-sans">
              {`${openCount} open ${openCount === 1 ? noun : `${noun}s`}${shown.length > openCount ? `, ${shown.length - openCount} closed` : ''}`}
            </Text>
            {ordered.map((item) => (
              <ListingCard key={String(item.id)} item={item} categoryKey={key} />
            ))}
            {shown.length === 0 && (
              <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                <Text style={{ color: Colors.textMuted, marginBottom: 12 }} className="font-sans">Nothing matches your search.</Text>
                <TouchableOpacity onPress={() => { setQuery(''); setFilter('all'); resetFilters(); }} accessibilityRole="button">
                  <Text style={{ color: Colors.primary, fontWeight: '600' }} className="font-sans">Clear search and filters</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
