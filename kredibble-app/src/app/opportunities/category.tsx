import { useLocalSearchParams } from 'expo-router';
import { CategoryList } from '../../components/opportunities/CategoryList';

/** A category without a route of its own: volunteering, scholarships, programmes, training and mentorship. */
export default function OpportunityCategoryScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  return <CategoryList key={key} categoryKey={String(key)} />;
}
