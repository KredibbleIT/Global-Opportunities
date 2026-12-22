import { CategoryList } from '../../components/opportunities/CategoryList';

/** Internships are listed with the jobs, under Careers; an older link that opens this screen still works. */
export default function InternshipsScreen() {
  return <CategoryList categoryKey="jobs" />;
}
