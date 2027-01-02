import { View, type ImageSourcePropType } from 'react-native';
import { useRouter } from 'expo-router';
import { PhotoTile } from '../ui/PhotoTile';

const GAP = 12;

/**
 * The ways into the app on Home, two across, the same for seekers and employers. Only the address of the opportunities differs: an employer's own
 * tab shows their posts, so theirs asks for every listing.
 */
export function HomeTiles({ opportunitiesRoute }: { opportunitiesRoute: string }) {
  const router = useRouter();
  const rows: { title: string; photo: ImageSourcePropType; route: string }[][] = [
    [
      { title: 'Opportunities', photo: require('../../../assets/images/photos/programmes.jpg'), route: opportunitiesRoute },
      { title: 'Experts', photo: require('../../../assets/images/photos/experts.jpg'), route: '/career' },
    ],
    [
      { title: 'Community', photo: require('../../../assets/images/photos/volunteering.jpg'), route: '/community' },
      { title: 'Career guides', photo: require('../../../assets/images/photos/guides.jpg'), route: '/career-resources' },
    ],
    [
      { title: 'News', photo: require('../../../assets/images/photos/news.jpg'), route: '/news' },
      { title: 'Our people', photo: require('../../../assets/images/photos/people.jpg'), route: '/profile/people' },
    ],
  ];
  return (
    <View style={{ gap: GAP }}>
      {rows.map((row) => (
        <View key={row[0].title} style={{ flexDirection: 'row', gap: GAP }}>
          {row.map((tile) => <PhotoTile key={tile.title} title={tile.title} photo={tile.photo} onPress={() => router.push(tile.route as never)} />)}
        </View>
      ))}
    </View>
  );
}
