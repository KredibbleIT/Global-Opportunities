import type { ImageSourcePropType } from 'react-native';
import { PROJECT_101_ROUTE } from '../lib/project-101';

/**
 * The ads in the carousel on Home, in the order they show. They live in the app for now, so changing one needs an app update.
 *
 * Artwork is 1050 x 564 (shown 350 x 188). Keep small words out of the picture: the title, text and button are drawn by the app, so they stay sharp,
 * grow with the phone's text size and can be read aloud.
 */
export interface Ad {
  id: 'training-101' | 'ambassador' | 'expert';
  image: ImageSourcePropType;
  /** `photo`: the title, text and button on the left of a photo. `artwork`: the picture carries the title; only the text and button are added. */
  layout: 'photo' | 'artwork';
  title: string;
  text: string;
  button: string;
  route: string;
}

/** The most ads shown at once; more than this and people never reach the last ones. */
export const MAX_ADS = 5;

export const ADS: Ad[] = [
  { id: 'training-101', image: require('../../assets/images/ads/training_101.jpg'), layout: 'artwork', title: '101 Training Sessions', text: 'Learn from industry professionals', button: 'See training', route: PROJECT_101_ROUTE },
  { id: 'ambassador', image: require('../../assets/images/ads/ambassador.jpg'), layout: 'photo', title: 'Become an ambassador', text: 'Help others find opportunities', button: 'Apply', route: '/ambassador' },
  { id: 'expert', image: require('../../assets/images/ads/expert.jpg'), layout: 'photo', title: 'Be listed as an expert', text: 'Let people find and contact you', button: 'Start', route: '/experts/apply' },
];
