import { Image } from 'expo-image';

export type ArtScene = 'welcome' | 'name' | 'weight' | 'goals' | 'colour';

/** `tucked` art has a flat bottom edge that hides behind the curved panel. */
const art = {
  welcome: { source: require('../../assets/images/onboarding/welcome.png'), ratio: 1536 / 800, tucked: true },
  name: { source: require('../../assets/images/onboarding/name.png'), ratio: 1536 / 800, tucked: true },
  weight: { source: require('../../assets/images/onboarding/weight.png'), ratio: 1536 / 1024, tucked: false },
  goals: { source: require('../../assets/images/onboarding/goals.png'), ratio: 1536 / 1024, tucked: false },
  colour: { source: require('../../assets/images/onboarding/colour.png'), ratio: 1536 / 1024, tucked: false },
} satisfies Record<ArtScene, { source: number; ratio: number; tucked: boolean }>;

export const artFor = (scene: ArtScene) => art[scene];

/** One of onboarding's illustrations, `width` wide. */
export function OnboardingArt({ scene, width }: { scene: ArtScene; width: number }) {
  const { source, ratio } = art[scene];
  return <Image source={source} style={{ width, height: width / ratio }} contentFit="contain" />;
}
