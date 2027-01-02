import { useLocalSearchParams } from 'expo-router';
import { CategoryList } from '../../components/opportunities/CategoryList';

/** A category without a route of its own: volunteering, scholarships, programmes, training and mentorship. */
export default function OpportunityCategoryScreen() {
  const { key, ad } = useLocalSearchParams<{ key: string; ad?: string }>();
  return <CategoryList key={key} categoryKey={String(key)} from101={ad === '101'} />;
}
