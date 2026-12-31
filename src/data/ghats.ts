import { ghatProfile } from './ghatProfiles';
import type { GhatProfile } from './ghatProfiles';

export type GhatStyle = 'open' | 'palace' | 'temple' | 'fort' | 'striped' | 'quiet' | 'aarti' | 'observatory' | 'pagoda' | 'arcade' | 'bridge';

const entries = [
  ['assi', 'Assi', 'open', 'Where the morning begins', 'Wide, open steps, riverside cafes and the morning music of Subah-e-Banaras mark the southern beginning of the traditional ghat walk. Look for the pipal tree and the boats gathering in the morning light.'],
  ['ganga-mahal-south', 'Ganga Mahal (South)', 'palace', 'A palace beside Assi', 'A palace-backed stretch immediately north of Assi. Its raised terraces introduce the continuous conversation between the city above and the river below.'],
  ['rewa', 'Rewa', 'palace', 'Rooms with a river view', 'The former Rewa palace gives this ghat its name. Its association with music students makes it a fitting neighbour to the musical life of southern Banaras.'],
  ['tulsi', 'Tulsi', 'temple', 'Poetry above the steps', 'Associated with the poet Tulsidas, this ochre riverfront rises toward temples and a monastery. The nearby Lolark Kund belongs to the older sacred geography of this neighbourhood.'],
  ['bhadaini', 'Bhadaini', 'open', 'The working waterfront', 'Bhadaini is also part of the city\'s everyday infrastructure, known for its waterworks. Here the monumental riverfront becomes a place of work, boats and ordinary routines.'],
  ['janaki', 'Janaki', 'temple', 'A quieter set of steps', 'Named for Janaki, another name for Sita, this small stretch brings a gentler rhythm to the southern ghats. Pause between the shrines and the river.'],
  ['anandamayi', 'Anandamayi', 'temple', 'An ashram by the Ganga', 'This ghat is associated with Anandamayi Ma and her ashram. Quiet terraces and pale walls distinguish its more contemplative character.'],
  ['bachraj', 'Bachraj', 'temple', 'The Jain riverfront', 'Also written as Vachcharaj or Vacharaj, this ghat reflects the Jain heritage of Banaras. Temple terraces and smaller river steps sit close together here.'],
  ['jain', 'Jain', 'temple', 'Small shrines, open water', 'Jain Ghat developed beside Bachraj and retains its connection to Jain worship. Everyday bathing and the lives of boatmen share this part of the riverfront.'],
  ['nishadraj', 'Nishadraj', 'open', 'The boatmen\'s stretch', 'The name recalls Nishadraj, the boatman king of the Ramayana. Boats, mooring ropes and the working river are the visual inspiration for this stop.'],
  ['prabhu', 'Prabhu', 'palace', 'An everyday palace ghat', 'Named for Maharaja Prabhu Narayan Singh, this stretch combines royal patronage with the ordinary life of the waterfront. The steps remain the meeting place between the two.'],
  ['panchkot', 'Panchkot', 'temple', 'Temples on the upper terrace', 'Temples associated with the Panchkot royal family stand above the steps. Follow the stairs upward to see the river from a different height.'],
  ['chet-singh', 'Chet Singh', 'fort', 'The fort on the river', 'A formidable fort-palace, buttresses, a large gateway and bastions make this one of the riverfront\'s most distinctive silhouettes. The fort is associated with the confrontation between Chet Singh and Warren Hastings in 1781.'],
  ['niranjani', 'Niranjani', 'temple', 'Beside the akhara', 'Associated with the Niranjani Akhara, this ghat belongs to the riverfront\'s long history of monastic communities. Deep shade and modest shrines shape this interpretation.'],
  ['mahanirvani', 'Mahanirvani', 'temple', 'An older, quieter rhythm', 'Another stretch associated with ascetic traditions. Small temple forms, weathered walls and the continuous steps make the boundary with neighbouring ghats subtle.'],
  ['shivala', 'Shivala', 'palace', 'Balconies over the Ganga', 'Shivala is known for its palace buildings and Nepali connections. Projecting balconies, worn plaster and high terraces create a layered, residential riverfront.'],
  ['gularia', 'Gularia', 'open', 'A name rooted in a tree', 'The ghat\'s name is linked to a gular tree that once stood here. This quieter stop is interpreted through shade, a few resting places and the daily river walk.'],
  ['dandi', 'Dandi', 'temple', 'The monastery steps', 'Named for staff-carrying ascetics, Dandi is associated with a nearby monastery. The small scale of its steps contrasts with the palatial waterfront nearby.'],
  ['hanuman', 'Hanuman', 'temple', 'Temple lanes and river light', 'The Hanuman temple anchors this ghat, in a neighbourhood with strong southern Indian connections. Narrow city lanes open suddenly onto the broad light of the river.'],
  ['prachin-hanuman', 'Prachin Hanuman', 'temple', 'An old sacred neighbourhood', 'The older Hanuman stretch is associated with Vallabhacharya. The adjoining Karnataka State frontage is represented with this stop in this 84-stop interpretation; lists divide these smaller frontages differently.'],
  ['harishchandra', 'Harishchandra', 'quiet', 'A place for quiet respect', 'One of Varanasi\'s two principal cremation ghats, named for the king remembered for his truthfulness. This is a living place of mourning, not a spectacle. Funeral activity is deliberately not depicted, and postcards are unavailable here.'],
  ['lali', 'Lali', 'open', 'Cloth in the river breeze', 'Associated with washermen and everyday river work. Drying cloth, worn sandstone and open water inspire the details along these steps.'],
  ['shankaracharya', 'Shankaracharya', 'temple', 'Southern traditions in Kashi', 'Shrines and an ashram connect this part of the riverfront with southern Indian spiritual traditions. The terrace is a small pause before the brighter steps of Kedar.'],
  ['kedar', 'Kedar', 'striped', 'The unmistakable red and white', 'The Kedareshwar temple and its bold red-and-white stripes distinguish Kedar from its neighbours. It is an important Shiva pilgrimage site with strong southern Indian connections and a lively local bathing ghat.'],
  ['chauki', 'Chauki', 'open', 'Life beneath the pipal tree', 'A large pipal tree and everyday activities, including drying clothes, give Chauki its intimate character. Climb to the shaded terrace and look back across the steps.'],
  ['kshemeshwar', 'Kshemeshwar', 'temple', 'A small monastic frontage', 'This smaller ghat developed around religious communities. Its inspiration here is the texture of modest shrines and closely packed houses rather than a single grand landmark.'],
  ['mansarovar', 'Mansarovar', 'temple', 'A Himalayan name on the Ganga', 'The name recalls the sacred Himalayan lake. Layered steps and temple architecture place that distant association within the everyday streets of Banaras.'],
  ['narad', 'Narad', 'temple', 'A riverfront with a musical name', 'Named for the sage Narad, associated with music and devotion. This stop is a reminder that Banaras is a city of musical traditions as much as stone and water.'],
  ['raja', 'Raja', 'palace', 'Maratha terraces', 'A ghat shaped by Maratha patronage, with substantial structures above the water. Its terraces belong to the long sequence of royal contributions to the riverfront.'],
  ['khori', 'Khori', 'palace', 'Temples behind the balconies', 'Also associated with the name Ganga Mahal, Khori overlooks the river through a close grouping of buildings and temples. Look for small recesses beneath the upper terraces.'],
  ['babua-pandey', 'Babua Pandey', 'open', 'The neighbourhood steps', 'This ghat carries the name of a local patron associated with wrestling. The interpretation focuses on the lived-in spaces between larger monuments.'],
  ['sarveshwar', 'Sarveshwar', 'temple', 'A little riverfront shrine', 'A smaller local ghat in the central sequence. Modest shrines, flower offerings and the continuous stone walk give it a quieter sense of place.'],
  ['digpatia', 'Digpatia', 'palace', 'A palace from Bengal', 'A palace built under Bengal patronage makes Digpatia stand out. Its tall frontage is part of the striking run of palace architecture before Dashashwamedh.'],
  ['chausathi', 'Chausathi', 'temple', 'Sixty-four goddesses', 'The name is associated with the sixty-four yoginis. Stairs and lanes connect the riverside with the sacred spaces above it.'],
  ['rana-mahal', 'Rana Mahal', 'palace', 'Udaipur meets Banaras', 'The Rana Mahal palace reflects patronage from Udaipur. Ochre walls, projecting balconies and layered rooflines inspire this part of the walk.'],
  ['darbhanga', 'Darbhanga', 'palace', 'A sandstone palace above the river', 'Darbhanga\'s imposing palace frontage is among the most recognisable views from the Ganga. Carved stone, high arcades and balconies overlook steep steps; the heritage hotel is part of its modern life.'],
  ['munshi', 'Munshi', 'palace', 'The grand stone staircase', 'Munshi continues the monumental palace frontage beside Darbhanga. The changing scale of stairs, arcades and narrow access lanes is the focus of this stop.'],
  ['ahilyabai', 'Ahilyabai', 'temple', 'The legacy of a great patron', 'Named for Ahilyabai Holkar, whose patronage shaped many sacred places in Kashi. The ghat leads into the busy central riverfront.'],
  ['shitala-south', 'Shitala (South)', 'temple', 'At the edge of the gathering', 'Dedicated to Shitala Devi and adjoining the main central ghats. Temple activity and the movement of pilgrims connect it closely to Dashashwamedh.'],
  ['dashashwamedh', 'Dashashwamedh', 'aarti', 'The river becomes a gathering place', 'One of the busiest ghats, known for the evening Ganga Aarti. Raised lamp platforms, parasols, flowers and clusters of boats inspire this scene. Choose evening light to see the lamps glow.'],
  ['prayag', 'Prayag', 'temple', 'A confluence in the city', 'Its name recalls the sacred confluence at Prayag. This small frontage is woven into the larger gathering spaces of the central ghats.'],
  ['rajendra-prasad', 'Rajendra Prasad', 'open', 'A broad public riverfront', 'Named for India\'s first president and formerly known as Ghoda Ghat. Broad steps connect it to the lively central waterfront.'],
  ['man-mandir', 'Man Mandir', 'observatory', 'A palace that watched the sky', 'The Man Mandir palace is distinguished by fine stone balconies and its rooftop astronomical observatory. Look upward: this stop brings the measurement of the sky into the riverfront skyline.'],
  ['tripura-bhairavi', 'Tripura Bhairavi', 'temple', 'A goddess in the lanes', 'Named for Tripura Bhairavi, this ghat connects the river with shrines in the close-knit streets above. A small temple frontage breaks up the adjoining palace walls.'],
  ['mir', 'Mir', 'palace', 'A layered central neighbourhood', 'Mir Ghat brings together older sacred associations and later building patronage. Close-set facades and narrow stairs create a more enclosed part of the walk.'],
  ['phuta', 'Phuta', 'open', 'A seam in the old waterfront', 'One of the smaller frontages in the central sequence. Patched walls and irregular stone colours are used here to suggest the repeated repair of a living riverfront.'],
  ['nepali', 'Nepali', 'pagoda', 'Carved wood and deep eaves', 'The Nepali temple neighbourhood introduces a different architectural language: dark timber, carved supports and layered pagoda roofs. It sits beside the Lalita stretch.'],
  ['lalita', 'Lalita', 'pagoda', 'The Nepali temple neighbourhood', 'Lalita Ghat is associated with Lalita Devi and the Ganga Keshav shrine. The nearby Nepali temple\'s tiered wooden roofs create a distinctive silhouette above the river.'],
  ['bauli', 'Bauli', 'palace', 'A merchant\'s riverfront', 'A small ghat reflecting the role of merchant patronage in the city. Recessed doors, raised platforms and old plaster give this stop a domestic scale.'],
  ['jalasen', 'Jalasen', 'quiet', 'A quiet approach', 'This stretch is associated with rites near the cremation ghats. It is treated as a quiet area in this experience; no funeral activity is depicted.'],
  ['khirki', 'Khirki', 'quiet', 'A respectful distance', 'A small frontage close to Manikarnika, with shrines and views toward the sacred cremation ground. This interpretation preserves a quiet walk without depicting private rites.'],
  ['manikarnika', 'Manikarnika', 'quiet', 'A sacred place of farewell', 'One of Hinduism\'s most sacred cremation grounds, associated with beliefs about liberation. This is a place for dignity and restraint. Funeral activity is omitted and the postcard tool is unavailable here.'],
  ['bajirao', 'Bajirao', 'temple', 'Stone at the waterline', 'Associated with Maratha building patronage and the area near the leaning Ratneshwar Mahadev temple. The river and the built edge come particularly close here.'],
  ['scindia', 'Scindia', 'temple', 'The leaning temple by the river', 'Scindia, also written Shinde, is known for the partially submerged leaning temple nearby. A small tilted temple at the waterline distinguishes this interpretation from the higher shrines.'],
  ['sankata', 'Sankata', 'temple', 'A temple above the steps', 'The Sankata Devi temple gives this ghat its identity. Follow the rising steps toward the dense neighbourhood above the river.'],
  ['ganga-mahal-north', 'Ganga Mahal (North)', 'palace', 'Another palace on the Ganga', 'This northern Ganga Mahal is distinct from the one beside Assi. Its palace frontage is associated with the Scindia family and Krishna devotion.'],
  ['bhonsale', 'Bhonsale', 'palace', 'The great Maratha frontage', 'The Bhonsale palace, associated with Nagpur\'s Maratha rulers, rises prominently above the steps. Its strong massing and repeated bays make a memorable riverfront facade.'],
  ['naya', 'Naya', 'open', 'The old working landing', 'Naya means new, but this stretch has its own history as a landing place. Boats and a more utilitarian waterfront inspire its character here.'],
  ['ganesha', 'Ganesha', 'temple', 'A shrine between landings', 'Connected with Ganesha worship and the adjoining Naya stretch. The smaller temple scale offers a contrast to the large palace nearby.'],
  ['mehta', 'Mehta', 'open', 'The evolving riverfront', 'A reminder that the ghats have continued to change through modern patronage and repair. Pale plaster and ordinary waterfront activity shape this stop.'],
  ['ram', 'Ram', 'temple', 'Bathing steps and temple lanes', 'A ghat that continues to draw devotees and bathers. Its small temple frontage opens toward the river through a sequence of terraces.'],
  ['jatara', 'Jatara', 'palace', 'A Peshwa-era connection', 'Also encountered as Jatar, this frontage is associated with Peshwa-era patronage. Its relationship with neighbouring Raja Gwalior is close, with no dramatic boundary between them.'],
  ['raja-gwalior', 'Raja Gwalior', 'palace', 'A continuous palace edge', 'This ghat continues beside Jatara. The interpretation keeps their terraces visually connected, as boundaries between named ghats are often much less obvious than a map suggests.'],
  ['mangala-gauri', 'Mangala Gauri', 'temple', 'Layers of devotion', 'Named for Mangala Gauri, this stretch combines several layers of religious history. Small shrines stand within a dense architectural setting.'],
  ['venimadhava', 'Venimadhava', 'temple', 'Near the five-river ghat', 'Also associated with the name Bindu Madhav, this sacred neighbourhood lies near Panchganga. Names and divisions differ across accounts of the riverfront.'],
  ['panchganga', 'Panchganga', 'arcade', 'Five rivers, one visible current', 'Tradition associates Panchganga with five sacred rivers, although only the Ganga is visible. Stone chambers, arcaded terraces and the Alamgir Mosque above the ghat make its skyline distinctive.'],
  ['durga', 'Durga', 'temple', 'The northern temple steps', 'A ghat shaped by temple patronage and later renovation. Its quieter northern setting makes the individual flights of stairs easier to notice.'],
  ['brahma', 'Brahma', 'temple', 'Monastic life above the water', 'Beside Durga, this ghat is associated with monastic life, including the Kashi Matha. Pale buildings and terraces provide a quiet continuation of the walk.'],
  ['bundi-parakota', 'Bundi Parakota', 'palace', 'Painted walls of the north', 'Associated with the rulers of Bundi and also known as Raja Mandira. Painted walls and an older fortified frontage inspire its architectural character.'],
  ['shitala-north', 'Shitala (North)', 'temple', 'A second Shitala frontage', 'This northern Shitala stretch is distinct from the one near Dashashwamedh. The repeated name is one reason lists of the ghats need careful reading.'],
  ['lal', 'Lal', 'palace', 'A place to rest', 'A ghat associated with merchant contributions and accommodation for visitors. Shaded platforms and modest guesthouse fronts are the focus here.'],
  ['hanuman-garhi', 'Hanuman Garhi', 'temple', 'An Ayodhya connection', 'The name recalls Hanuman Garhi and traditions associated with Ayodhya. Its temple character sits within the quieter northern riverfront.'],
  ['gai', 'Gai', 'open', 'The quieter edge of old Kashi', 'Associated with the earlier extent of ancient Kashi. Worn steps and a less monumental frontage bring the northern walk back to an everyday scale.'],
  ['badri-narayan', 'Badri Narayan', 'temple', 'A Himalayan connection', 'The name links this ghat to the Badri Narayan tradition of the Himalayas. A compact temple above the river is the visual anchor of this stop.'],
  ['trilochan', 'Trilochan', 'temple', 'The three-eyed Shiva', 'Known for the Trilochan Shiva temple and its ritual associations. Rustic plaster, stepped access and smaller shrine forms distinguish this part of the north.'],
  ['gola', 'Gola', 'open', 'The ferry landing', 'Historically associated with river transport. The scene returns to moored boats, working steps and open views across the Ganga.'],
  ['nandeshwar', 'Nandeshwar', 'temple', 'A neighbourhood by the river', 'A smaller ghat shaped by local community life. Modest temple architecture and the narrow walk between steps and houses inspire this stop.'],
  ['sakka', 'Sakka', 'open', 'The washermen\'s steps', 'Associated with washermen communities. Drying cloth and broad working surfaces bring colour to an otherwise quieter waterfront.'],
  ['teliyanala', 'Teliyanala', 'open', 'The working neighbourhood', 'A ghat connected with occupational settlements and the city\'s everyday economy. Its interpretation favours simple houses and practical river access.'],
  ['naya-phuta', 'Naya Phuta', 'open', 'A renewed piece of riverfront', 'This name reflects the changing and repaired nature of the ghats. Old-looking stone sits beside newer plaster in this deliberately mixed frontage.'],
  ['prahlad', 'Prahlad', 'temple', 'Stories of devotion', 'Named for Prahlad and associated with Vishnu devotion. Several temple forms give the northern stretch a more sacred architectural character again.'],
  ['rani', 'Rani', 'palace', 'A queen\'s house above the river', 'The name is associated with a royal residence built above the ghat. A final palace-like frontage overlooks the widening northern view.'],
  ['raj', 'Raj', 'bridge', 'The river and the railway bridge', 'A historic ferry area close to the Malviya Bridge and the older northern city. The bridge becomes a landmark across the open river. Modern Namo Ghat belongs to this evolving northern waterfront, outside this traditional selection.'],
  ['adi-keshav', 'Adi Keshav', 'temple', 'Where the Varuna meets the Ganga', 'The northern end of this walk, associated with the Adi Keshav Vishnu temple and the Varuna-Ganga confluence. The riverfront opens out, and the city gives way to a quieter horizon.'],
] as const satisfies readonly (readonly [string, string, GhatStyle, string, string])[];

export type GhatId = typeof entries[number][0];
export interface Ghat {
  id: GhatId;
  name: string;
  index: number;
  style: GhatStyle;
  subtitle: string;
  story: string;
  district: 'Southern ghats' | 'Central ghats' | 'Northern ghats';
  landmark: boolean;
  quiet: boolean;
  color: string;
  appearance: GhatProfile;
}

export const landmarkIds: readonly GhatId[] = [
  'assi', 'tulsi', 'chet-singh', 'shivala', 'kedar', 'darbhanga', 'dashashwamedh',
  'man-mandir', 'lalita', 'scindia', 'bhonsale', 'panchganga', 'trilochan', 'raj', 'adi-keshav',
];

export const ghats: readonly Ghat[] = entries.map(([id, name, style, subtitle, story], index) => ({
  id, name: `${name} Ghat`, index, style, subtitle, story,
  district: index < 23 ? 'Southern ghats' : index < 65 ? 'Central ghats' : 'Northern ghats',
  landmark: landmarkIds.includes(id),
  quiet: style === 'quiet',
  color: ghatProfile(id).color, appearance: ghatProfile(id),
}));

const byId = new Map(ghats.map(ghat => [ghat.id, ghat]));

export function isGhatId(value: unknown): value is GhatId {
  return typeof value === 'string' && byId.has(value as GhatId);
}

export function getGhat(id: GhatId): Ghat {
  const ghat = byId.get(id);
  if (!ghat) throw new Error(`Unknown ghat: ${id}`);
  return ghat;
}

export function realMapUrl(ghat: Ghat): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${ghat.name}, Varanasi, India`)}`;
}

export const references = [
  { title: 'Incredible India - Varanasi', url: 'https://www.incredibleindia.gov.in/en/uttar-pradesh/varanasi', note: 'Riverfront life, morning gatherings, lanes, food and temple traditions.' },
  { title: 'UP Tourism - Chet Singh Ghat', url: 'https://uptourism.gov.in/en/article/chet-singh-ghat', note: 'Fort, buttresses, gateway, bastions and Rajput architectural details.' },
  { title: 'Roobaroo Walks - the 84+ ghats', url: 'https://roobaroowalks.com/a-comprehensive-guide-to-the-84-ghats-of-varanasi/', note: 'South-to-north names and neighbourhood context. Counts and subdivisions vary.' },
  { title: 'Wikimedia Commons - Kedar Ghat', url: 'https://commons.wikimedia.org/wiki/Category:Kedar_Ghat', note: 'Photographic reference for the distinctive red-and-white treatment.' },
  { title: 'Prayag Samagam - the Varanasi ghats', url: 'https://prayagsamagam.com/varanasi-ghats/', note: 'Photographic study of boats, weathered steps and everyday riverfront details.' },
] as const;
