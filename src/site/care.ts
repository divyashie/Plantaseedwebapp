/**
 * Care facts for each plant: light, space, water and skill level, with tips for the
 * four corners of Mauritius. Used by the plant pages and the "help me choose" finder.
 */

export type SpaceKey = 'pot' | 'hanging' | 'bed' | 'garden';
export type LightKey = 'full-sun' | 'partial-shade' | 'shade';
export type RegionKey = 'west' | 'north' | 'plateau' | 'east';

export interface PlantTag {
  light: LightKey[];
  space: SpaceKey[];
  water: 'Low' | 'Moderate' | 'Regular';
  skill: 'Easy' | 'Needs a little care';
  regionTip?: Partial<Record<RegionKey, string>>;
}

export const SPACE_OPTIONS: { key: SpaceKey; label: string; hint: string }[] = [
  { key: 'pot', label: 'A pot or windowsill', hint: 'Small container, indoors or on a ledge' },
  { key: 'hanging', label: 'Balcony or hanging spot', hint: 'Hanging baskets, trailing plants' },
  { key: 'bed', label: 'Small garden bed', hint: 'A patch of soil, courtyard or patio' },
  { key: 'garden', label: 'A full garden', hint: 'Room for something that grows tall or wide' },
];

export const LIGHT_OPTIONS: { key: LightKey; label: string; hint: string }[] = [
  { key: 'full-sun', label: 'Full sun', hint: 'Direct sun most of the day' },
  { key: 'partial-shade', label: 'Partial shade', hint: 'A few hours of direct sun' },
  { key: 'shade', label: 'Mostly shade', hint: 'Bright but indirect light' },
];

export const REGIONS: { key: RegionKey; label: string; blurb: string }[] = [
  { key: 'west', label: 'West Coast', blurb: 'Hot and the driest part of the island: Black River, Flic-en-Flac, Tamarin' },
  { key: 'north', label: 'North Coast', blurb: 'Warm and coastal: Grand Baie, Trou aux Biches, Pereybère' },
  { key: 'plateau', label: 'Central Plateau', blurb: 'Cooler, wetter and often cloudy: Curepipe, Vacoas, Moka' },
  { key: 'east', label: 'East Coast', blurb: 'Humid, with steady trade winds: Belle Mare, Flacq, Trou d’Eau Douce' },
];

const CATEGORY_DEFAULT_TAGS: Record<string, PlantTag> = {
  succulents: { light: ['full-sun', 'partial-shade'], space: ['pot', 'bed'], water: 'Low', skill: 'Easy' },
  herbs: { light: ['full-sun', 'partial-shade'], space: ['pot', 'bed'], water: 'Moderate', skill: 'Easy' },
  plants: { light: ['partial-shade', 'shade'], space: ['pot', 'hanging', 'bed'], water: 'Moderate', skill: 'Easy' },
};

const FALLBACK_TAG: PlantTag = { light: ['partial-shade'], space: ['pot', 'bed'], water: 'Moderate', skill: 'Easy' };

const PLANT_CARE_TAGS: Record<string, PlantTag> = {
  'Jade Plant': {
    light: ['full-sun', 'partial-shade'],
    space: ['pot'],
    water: 'Low',
    skill: 'Easy',
    regionTip: {
      west: 'Loves the dry West Coast sun, so it is one of the easiest picks there.',
      plateau: 'Give it your sunniest spot and let the soil dry out between waterings in the wetter Plateau air.',
    },
  },
  Stonecrop: {
    light: ['full-sun'],
    space: ['pot', 'bed'],
    water: 'Low',
    skill: 'Easy',
    regionTip: {
      west: 'A natural fit for West Coast dryness and heat.',
      east: 'Plant in a raised bed or pot so it drains well through East Coast rain.',
    },
  },
  'Flaming Katy': {
    light: ['full-sun', 'partial-shade'],
    space: ['pot'],
    water: 'Low',
    skill: 'Easy',
    regionTip: {
      plateau: 'Keep it under cover from heavy Plateau rain, as it likes to dry out between waterings.',
    },
  },
  'Golden Pothos': {
    light: ['partial-shade', 'shade'],
    space: ['pot', 'hanging'],
    water: 'Moderate',
    skill: 'Easy',
    regionTip: {
      east: 'Thrives in East Coast humidity.',
      north: 'Happy on a shaded North Coast balcony, out of the harshest midday sun.',
    },
  },
  'Turtle Vine': {
    light: ['partial-shade', 'shade'],
    space: ['pot', 'hanging'],
    water: 'Moderate',
    skill: 'Easy',
    regionTip: {
      east: 'Enjoys the humidity of the East Coast.',
      plateau: 'Handles the Plateau’s cooler, damper air well.',
    },
  },
  Orchid: {
    light: ['partial-shade', 'shade'],
    space: ['pot', 'hanging'],
    water: 'Moderate',
    skill: 'Needs a little care',
    regionTip: {
      plateau: 'The Plateau’s cooler, humid air is close to ideal orchid weather.',
      west: 'Keep it shaded and mist often to offset the West Coast’s dry heat.',
    },
  },
  Oncidium: {
    light: ['partial-shade', 'shade'],
    space: ['pot', 'hanging'],
    water: 'Moderate',
    skill: 'Needs a little care',
    regionTip: {
      plateau: 'Humid Plateau air suits this orchid especially well.',
      west: 'Shade it from direct afternoon sun and mist regularly on the West Coast.',
    },
  },
  'Smoke Bush': {
    light: ['full-sun'],
    space: ['garden'],
    water: 'Moderate',
    skill: 'Easy',
    regionTip: {
      west: 'Full West Coast sun brings out its best foliage colour.',
      east: 'Give it a sheltered spot away from the strongest East Coast winds.',
    },
  },
};

export function getPlantTag(product: { title: string; category: string }): PlantTag {
  return PLANT_CARE_TAGS[product.title] ?? CATEGORY_DEFAULT_TAGS[product.category] ?? FALLBACK_TAG;
}

const LIGHT_LABEL: Record<LightKey, string> = { 'full-sun': 'Full sun', 'partial-shade': 'Partial shade', shade: 'Shade' };
const SPACE_LABEL: Record<SpaceKey, string> = { pot: 'Pots', hanging: 'Hanging baskets', bed: 'Garden beds', garden: 'Open garden' };

export const lightText = (t: PlantTag) => t.light.map((l) => LIGHT_LABEL[l]).join(' to ');
export const spaceText = (t: PlantTag) => t.space.map((s) => SPACE_LABEL[s]).join(', ');
