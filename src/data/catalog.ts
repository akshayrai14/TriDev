export type FlowerId =
  | 'rose' | 'orchid' | 'sunflower' | 'adenium'
  | 'lavender' | 'daisy' | 'hydrangea' | 'strelitzia';
export type TreeId = 'birch' | 'maple' | 'willow';
export type SpeciesId = FlowerId | TreeId;

export interface Species {
  id: SpeciesId;
  name: string;
  scientific: string;
  family: string;
  kind: 'flower' | 'tree';
  color: string;
  subtitle: string;
  description: string;
  fact: string;
  origin: string;
  season: string;
  light: string;
  water: string;
  height: string;
}

export const catalog: readonly Species[] = [
  {
    id: 'rose', name: 'Damask rose', scientific: 'Rosa x damascena',
    family: 'Rosaceae', kind: 'flower', color: '#dc6c85',
    subtitle: 'A thousand petals. One unmistakable perfume.',
    description: 'Soft, overlapping petals spiral into the heart of this old garden rose. Its arching stems carry compound, finely toothed leaves. Damask roses have been cultivated for centuries for their wonderfully rich fragrance.',
    fact: 'Rose oil is concentrated enough that thousands of flowers are needed to produce a small quantity. The blossoms are often picked in the cool of early morning.',
    origin: 'Ancient garden hybrid', season: 'Late spring - summer',
    light: 'Full sun', water: 'Deep, regular watering', height: '1.5 - 2 metres',
  },
  {
    id: 'orchid', name: 'Moth orchid', scientific: 'Phalaenopsis spp.',
    family: 'Orchidaceae', kind: 'flower', color: '#c68ccc',
    subtitle: 'A small constellation of wing-shaped blooms.',
    description: 'An arching flower spike carries broad, gently veined petals and a vividly coloured lip. In their native forests, many moth orchids grow on tree branches, using their fleshy roots to catch moisture rather than drawing food from the tree.',
    fact: 'The distinctive central lip is a landing platform for pollinators. Orchid flowers are bilaterally symmetrical, just like a human face.',
    origin: 'Tropical Asia & Australia', season: 'Often winter - spring',
    light: 'Bright, filtered light', water: 'Let roots breathe between watering', height: '20 - 90 centimetres',
  },
  {
    id: 'sunflower', name: 'Sunflower', scientific: 'Helianthus annuus',
    family: 'Asteraceae', kind: 'flower', color: '#eab944',
    subtitle: 'A little sunshine, growing out of the ground.',
    description: 'Golden ray florets surround a densely packed centre of tiny disc florets. A sturdy, slightly hairy stem and broad, heart-shaped leaves help support the heavy flower head. Each seed develops from its own individual flower.',
    fact: 'Young sunflower buds can track the sun. Mature flower heads usually settle facing east rather than following it all day.',
    origin: 'North America', season: 'Summer - early autumn',
    light: 'Full sun', water: 'Regular, well-drained', height: '1 - 3 metres',
  },
  {
    id: 'adenium', name: 'Desert rose', scientific: 'Adenium obesum',
    family: 'Apocynaceae', kind: 'flower', color: '#ed7997',
    subtitle: 'Desert resilience, dressed in pink.',
    description: 'Five flared petals fade from a deep pink margin to a pale throat. The sculptural, swollen base stores water, while glossy leaves cluster at the ends of its branches. Despite its common name, this succulent is not a true rose.',
    fact: 'Its swollen trunk is called a caudex. All parts contain toxic sap: admire this ornamental plant without touching or tasting it.',
    origin: 'Sub-Saharan Africa & Arabian Peninsula', season: 'Warm months',
    light: 'Full sun', water: 'Sparse; allow soil to dry', height: '0.5 - 3 metres',
  },
  {
    id: 'lavender', name: 'English lavender', scientific: 'Lavandula angustifolia',
    family: 'Lamiaceae', kind: 'flower', color: '#9a90cb',
    subtitle: 'The soft purple pause along the path.',
    description: 'Slender silver-green leaves sit beneath upright spikes of tiny violet flowers. This drought-tolerant shrub thrives in sunny, freely draining soil. Its aromatic foliage and nectar-rich flowers make it a favourite of gardeners and bees.',
    fact: 'Although called English lavender, the species is native to the Mediterranean. Poor, well-drained soils often suit it better than rich, wet ones.',
    origin: 'Mediterranean', season: 'Late spring - summer',
    light: 'Full sun', water: 'Low once established', height: '30 - 90 centimetres',
  },
  {
    id: 'daisy', name: 'Shasta daisy', scientific: 'Leucanthemum x superbum',
    family: 'Asteraceae', kind: 'flower', color: '#eee6c9',
    subtitle: 'Beautifully ordinary. Quietly extraordinary.',
    description: 'A bright yellow centre is framed by an orderly ring of white ray florets. Strong green stems rise above a clump of toothed leaves. Shasta daisies bring a wonderfully simple silhouette to a mixed summer border.',
    fact: 'The Shasta daisy is a garden hybrid developed by horticulturist Luther Burbank. Its name refers to the snowy slopes of Mount Shasta.',
    origin: 'Garden hybrid', season: 'Summer',
    light: 'Full sun to light shade', water: 'Moderate', height: '45 - 100 centimetres',
  },
  {
    id: 'hydrangea', name: 'Bigleaf hydrangea', scientific: 'Hydrangea macrophylla',
    family: 'Hydrangeaceae', kind: 'flower', color: '#a6bde0',
    subtitle: 'A cloud of blue at the edge of the shade.',
    description: 'Rounded flower heads gather dozens of four-sepalled florets above large, glossy, serrated leaves. These generous, deciduous shrubs prefer shelter from harsh afternoon sun and a soil that retains some moisture.',
    fact: 'Some cultivars shift between pink and blue depending on aluminium availability in the soil, which is influenced by soil pH. White cultivars generally do not change in the same way.',
    origin: 'Japan', season: 'Summer - early autumn',
    light: 'Morning sun, afternoon shade', water: 'Consistently moist, not waterlogged', height: '1 - 2 metres',
  },
  {
    id: 'strelitzia', name: 'Bird of paradise', scientific: 'Strelitzia reginae',
    family: 'Strelitziaceae', kind: 'flower', color: '#ed964c',
    subtitle: 'A tropical bird that decided to become a flower.',
    description: 'Brilliant orange sepals and vivid blue petals rise from a pointed, boat-shaped bract. Broad, paddle-shaped leaves stand on long stalks, giving this evergreen perennial its unmistakably architectural shape.',
    fact: 'In its native habitat, birds perch on the flower to reach nectar. Their weight helps expose pollen, making them part of the plant’s pollination story.',
    origin: 'South Africa', season: 'Winter - spring in mild climates',
    light: 'Sun to partial shade', water: 'Moderate; good drainage', height: '1 - 1.5 metres',
  },
  {
    id: 'birch', name: 'Silver birch', scientific: 'Betula pendula',
    family: 'Betulaceae', kind: 'tree', color: '#b3c58a',
    subtitle: 'White bark. Dancing leaves. A little woodland light.',
    description: 'Papery white bark, dark fissures and fine, pendulous branch tips give the silver birch a delicate silhouette. Its small, toothed leaves turn golden in autumn, allowing generous dappled light to reach the woodland floor.',
    fact: 'Birches are pioneer trees: they often establish quickly on open ground and help create conditions for a more diverse woodland.',
    origin: 'Europe & parts of Asia', season: 'Deciduous',
    light: 'Full sun', water: 'Moderate', height: '15 - 25 metres',
  },
  {
    id: 'maple', name: 'Japanese maple', scientific: 'Acer palmatum',
    family: 'Sapindaceae', kind: 'tree', color: '#b9706b',
    subtitle: 'A canopy of tiny, open hands.',
    description: 'Finely divided, hand-shaped leaves spread across a graceful branching canopy. Garden cultivars range from bright green to deep burgundy, often putting on a spectacular show of autumn colour.',
    fact: 'The name palmatum refers to the palm-like shape of the leaf. The familiar paired, winged seeds are called samaras.',
    origin: 'Japan, Korea & China', season: 'Deciduous',
    light: 'Sheltered sun or partial shade', water: 'Even moisture', height: '4 - 10 metres',
  },
  {
    id: 'willow', name: 'Weeping willow', scientific: 'Salix babylonica',
    family: 'Salicaceae', kind: 'tree', color: '#a4ba6c',
    subtitle: 'Where the garden leans down to meet the water.',
    description: 'Long, flexible branchlets hang in curtains above the water. Narrow leaves are green above and paler beneath, catching the light as they move. Willows are fast-growing trees naturally associated with moist ground.',
    fact: 'Willow roots can spread widely in search of moisture. In real gardens, these large trees need generous space away from drains and buildings.',
    origin: 'Northern China', season: 'Deciduous',
    light: 'Full sun', water: 'Moist soils', height: '15 - 25 metres',
  },
];

export const flowerIds: readonly FlowerId[] = [
  'rose', 'orchid', 'sunflower', 'adenium',
  'lavender', 'daisy', 'hydrangea', 'strelitzia',
];
export const speciesById = Object.fromEntries(catalog.map(s => [s.id, s])) as Record<SpeciesId, Species>;
export function isSpeciesId(value: unknown): value is SpeciesId {
  return typeof value === 'string' && catalog.some(s => s.id === value);
}
export function isFlowerId(value: unknown): value is FlowerId {
  return typeof value === 'string' && flowerIds.some(id => id === value);
}

export interface GardenStation {
  id: string;
  species: SpeciesId;
  x: number;
  z: number;
  radius: number;
  count: number;
  label: string;
}

export interface PlantedFlower {
  id: string;
  species: FlowerId;
  x: number;
  z: number;
}
