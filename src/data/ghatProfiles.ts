import type { GhatId } from './ghats';

export type GhatPlan = 'plaza' | 'palace' | 'temple' | 'monastery' | 'fort' | 'waterworks' | 'workyard' | 'pagoda' | 'gateway' | 'arcade' | 'bridge';
export type ShrineDeity = 'shiva' | 'vishnu' | 'devi' | 'hanuman' | 'ganesha' | 'jain' | 'none';
export interface GhatProfile {
  plan: GhatPlan;
  color: string;
  level: number;
  upperSteps: number;
  upperTread: number;
  walkFrom: number;
  walkTo: number;
  setback: number;
  height: number;
  deity: ShrineDeity;
  note: string;
}
type ProfileSeed = readonly [
  plan: GhatPlan, color: string, level: number, upperSteps: number,
  walkFrom: number, walkTo: number, setback: number, height: number,
  deity: ShrineDeity, note: string,
];

// Dimensions are compressed art direction, not surveyed measurements.
const profiles = {
  assi: ['plaza', '#b9543d', 0, 6, -7, 6, 2.0, 5.2, 'shiva', 'An open, low riverfront: broad flat gathering space, short flights, small red shrines and a peepal canopy.'],
  'ganga-mahal-south': ['palace', '#c5b69b', 1, 15, -4, 2.6, 1.1, 11.8, 'none', 'A pale palace wall and projecting bays immediately beyond Assi, with a much tighter upper terrace.'],
  rewa: ['palace', '#d8c7a5', 2, 14, -4.2, 3, 2.4, 10.3, 'none', 'A restrained palace frontage, shaded verandas and a stepped approach below the music neighbourhood.'],
  tulsi: ['monastery', '#ba8156', 3, 17, -4, 2.3, 3.1, 9.3, 'hanuman', 'Ochre monastery walls and temple forms above longer stairs; a layered rather than palatial skyline.'],
  bhadaini: ['waterworks', '#b6b9aa', 1, 10, -5.5, 4.5, 3.5, 7.8, 'none', 'A working waterworks edge, dominated by a tall water tower rather than a line of temples.'],
  janaki: ['temple', '#e0d6be', 2, 12, -4.2, 3.8, 2.2, 7.2, 'devi', 'A pale, compact devotional frontage with domestic walls and a smaller shrine terrace.'],
  anandamayi: ['monastery', '#e4dfcf', 4, 18, -4, 2.3, 1.8, 10.7, 'devi', 'Light ashram walls, enclosed terraces and an unhurried, comparatively quiet approach.'],
  bachraj: ['temple', '#e0d8c2', 3, 16, -3.6, 2.9, 2.6, 8.4, 'jain', 'Jain temple character: pale stone, restrained ornament and a raised sacred precinct.'],
  jain: ['temple', '#d5c6a9', 1, 11, -4.8, 4.0, 3.9, 6.8, 'jain', 'A smaller adjoining Jain frontage, broader bathing ledges and scattered working boats.'],
  nishadraj: ['workyard', '#b99c78', 0, 8, -5.8, 4.7, 5.3, 6.0, 'none', 'A practical boatmen\'s landing with ropes, low rooms and open working ground.'],
  prabhu: ['palace', '#c5a27c', 2, 14, -4, 2.6, 3.7, 10.4, 'none', 'Domestic palace scale, weathered plaster and an everyday staircase down to the landing.'],
  panchkot: ['temple', '#c9b68e', 5, 20, -3.5, 2.1, 1.9, 9.2, 'shiva', 'A temple terrace set higher above a long, concentrated flight of river steps.'],
  'chet-singh': ['fort', '#b7775b', 4, 24, -2.7, 1.8, 0.45, 15.5, 'none', 'Fort and stairs: tall bastions, an imposing central gateway and very little flat ground against the fort.'],
  niranjani: ['monastery', '#bfad87', 3, 18, -3.8, 2.6, 2.4, 8.7, 'shiva', 'Akhara walls and deeply shaded small shrines, less open than the adjoining working ghats.'],
  mahanirvani: ['monastery', '#cbbfa2', 2, 16, -4.4, 2.9, 3.2, 8.1, 'shiva', 'Weathered monastic walls, several small sacred forms and unevenly set back domestic rooms.'],
  shivala: ['palace', '#cdb389', 5, 22, -3, 2.1, 1.0, 14.9, 'none', 'A tall palace-and-hotel frontage with projecting balconies, a high plinth and many stairs below it.'],
  gularia: ['plaza', '#c1ad89', 1, 9, -5.2, 4.2, 4.6, 6.6, 'none', 'A small shaded pause with a tree, low rooms and more open water than monumental architecture.'],
  dandi: ['monastery', '#d6c9aa', 2, 13, -4.3, 3.4, 2.7, 8.6, 'shiva', 'A modest monastery frontage with narrow access and a short upper platform.'],
  hanuman: ['temple', '#c5996d', 4, 19, -3.6, 2.4, 2.0, 10.1, 'hanuman', 'Temple lanes above a longer staircase, with a compact Hanuman shrine between close buildings.'],
  'prachin-hanuman': ['monastery', '#d9c6a3', 3, 17, -4.0, 3.1, 3.5, 9.5, 'hanuman', 'An older religious neighbourhood: monastery rooms, temple thresholds and layered terraces.'],
  harishchandra: ['workyard', '#b5aba0', 1, 12, -5.0, 4.0, 4.2, 8.0, 'none', 'A deliberately quiet, restrained stone frontage; private rites and funeral activity are not depicted.'],
  lali: ['workyard', '#b7ac96', 0, 9, -6.1, 5.2, 5.0, 6.3, 'none', 'Broad working ledges, drying cloth and patched, low retaining walls.'],
  shankaracharya: ['monastery', '#d2c1a2', 2, 15, -4.0, 2.7, 2.8, 8.8, 'shiva', 'Closely grouped shrines and an ashram, forming a transition toward Kedar.'],
  kedar: ['temple', '#d7bf6f', 4, 21, -3.5, 2.2, 1.6, 9.8, 'shiva', 'Yellow-toned temple frontage above horizontal red risers and pale treads; a busy bathing edge.'],
  chauki: ['plaza', '#c6b38e', 1, 11, -6.0, 4.2, 4.0, 7.1, 'none', 'A large peepal tree, shaded platforms, laundry and small-scale daily life.'],
  kshemeshwar: ['monastery', '#bfb393', 3, 14, -4.1, 3.1, 3.2, 7.9, 'shiva', 'A smaller monastic precinct, closely packed walls and an intimate shrine entrance.'],
  mansarovar: ['temple', '#cab18e', 5, 18, -3.7, 2.0, 2.9, 9.6, 'shiva', 'Multiple levels of steps and a temple terrace tucked into a compact hillside frontage.'],
  narad: ['temple', '#c8a476', 2, 15, -4.5, 3.7, 3.6, 8.0, 'vishnu', 'A small sacred frontage set among closely spaced domestic rooms and modest landings.'],
  raja: ['palace', '#c5a071', 4, 19, -3.2, 2.7, 1.8, 12.6, 'none', 'A substantial Maratha-era mass above the water, with successive high terraces.'],
  khori: ['monastery', '#d6bc93', 3, 16, -4.1, 2.8, 3.9, 10.0, 'shiva', 'Closely grouped balconies and shrines with deep recesses under the upper terrace.'],
  'babua-pandey': ['workyard', '#bca685', 1, 10, -5.7, 4.1, 4.7, 7.3, 'none', 'Neighbourhood scale, a wrestling-community context and worn, spacious working steps.'],
  sarveshwar: ['temple', '#d7c29f', 2, 12, -4.8, 3.3, 3.0, 6.9, 'shiva', 'A small local shrine, flower offerings and an understated low roofline.'],
  digpatia: ['palace', '#c6a682', 4, 20, -3.3, 2.5, 1.4, 13.4, 'none', 'A tall Bengal-patronage palace with an emphatic vertical frontage above the steps.'],
  chausathi: ['temple', '#c5ab8a', 5, 19, -3.6, 2.3, 2.5, 9.7, 'devi', 'A long approach toward the goddess shrine and tight city lanes beyond the upper terrace.'],
  'rana-mahal': ['palace', '#bb8459', 4, 18, -3.6, 2.2, 1.1, 12.7, 'none', 'Ochre Udaipur-linked palace walls, projecting bays and a stepped, layered roofline.'],
  darbhanga: ['palace', '#c7b18a', 6, 23, -3.0, 1.6, 0.6, 17.2, 'none', 'A monumental sandstone palace and heritage-hotel silhouette above especially steep, high stairs.'],
  munshi: ['palace', '#c8b695', 5, 22, -3.4, 1.9, 1.5, 15.1, 'none', 'The broad grand stone stair adjoining Darbhanga, with deep arcades and palatial upper rooms.'],
  ahilyabai: ['monastery', '#d6c6a3', 3, 17, -4.1, 3.0, 2.4, 10.2, 'shiva', 'A devotional frontage of pale rooms and terraces on the approach to the central gathering grounds.'],
  'shitala-south': ['temple', '#cbaa74', 2, 14, -4.5, 3.9, 2.1, 8.7, 'devi', 'A compact goddess shrine beside a busy public landing; distinct from northern Shitala.'],
  dashashwamedh: ['plaza', '#d0a15c', 1, 11, -6.0, 5.1, 3.7, 10.2, 'shiva', 'A busy open gathering ground with aarti platforms, parasols, flags and a dense cluster of boats.'],
  prayag: ['temple', '#d3c1a2', 2, 13, -4.4, 3.7, 2.8, 8.3, 'shiva', 'A smaller temple frontage woven into the broad central gathering area.'],
  'rajendra-prasad': ['plaza', '#c9b693', 0, 8, -6.4, 5.8, 5.2, 8.9, 'none', 'Broad public steps and an open terrace rather than a single dominant temple or palace.'],
  'man-mandir': ['palace', '#c6a070', 4, 20, -3.4, 2.2, 1.0, 14.3, 'none', 'Fine projecting stone balconies and a rooftop observatory above a strongly enclosed palace edge.'],
  'tripura-bhairavi': ['temple', '#c29577', 3, 17, -4, 2.7, 3.1, 8.4, 'devi', 'An intimate goddess shrine and narrow, enclosed upper access between larger frontages.'],
  mir: ['palace', '#c5b293', 5, 19, -3.5, 2.1, 2.2, 11.4, 'none', 'Close-set buildings, deep thresholds and comparatively narrow, high stairs.'],
  phuta: ['workyard', '#b8ae98', 2, 12, -5.0, 4.4, 4.8, 7.6, 'none', 'Patched stone, uneven plaster and small repaired terraces rather than a grand facade.'],
  nepali: ['pagoda', '#934f3c', 5, 21, -3.4, 2.0, 2.8, 9.5, 'shiva', 'Dark carved timber, reddish walls, deep eaves and layered Nepali-style roofs.'],
  lalita: ['gateway', '#d4c3a2', 3, 18, -4.5, 3.8, 2.5, 11.2, 'vishnu', 'A broader gateway approach beside the Nepali temple neighbourhood, with pale stone terraces.'],
  bauli: ['palace', '#c1a889', 4, 15, -4.0, 2.8, 3.4, 9.9, 'none', 'A merchant-patronage frontage with recessed doors and close, raised domestic platforms.'],
  jalasen: ['workyard', '#b7ad9b', 2, 13, -4.8, 3.3, 4.1, 8.4, 'none', 'A quiet approach with restrained walls and no depiction of private rites.'],
  khirki: ['monastery', '#b7ac96', 3, 16, -4.1, 2.8, 3.3, 9.1, 'none', 'Close-set sacred buildings and a quiet, respectful passage near Manikarnika.'],
  manikarnika: ['monastery', '#b5a68c', 4, 20, -3.8, 2.1, 1.9, 12.0, 'none', 'A layered sacred frontage kept quiet; no funeral activity, crowds or postcards are added.'],
  bajirao: ['temple', '#bba783', 2, 16, -4.1, 2.5, 2.0, 8.9, 'shiva', 'Old stone and shrines close to the water, approaching the leaning temple neighbourhood.'],
  scindia: ['temple', '#b8a380', 4, 20, -3.5, 2.0, 1.7, 10.6, 'shiva', 'A pale stepped frontage and the distinct tilted, partly submerged temple at the waterline.'],
  sankata: ['temple', '#c2aa8b', 5, 21, -3.3, 2.2, 2.5, 10.4, 'devi', 'Steep access toward the goddess shrine and tightly layered rooms behind the upper steps.'],
  'ganga-mahal-north': ['palace', '#d2c39f', 3, 18, -3.9, 2.6, 1.3, 12.1, 'none', 'A second, northern palace frontage with a compact raised terrace; not the palace beside Assi.'],
  bhonsale: ['palace', '#bfa888', 5, 22, -3.0, 2.0, 0.8, 15.8, 'none', 'A broad, strongly massed Maratha palace with repeated bays and a dense roofline.'],
  naya: ['workyard', '#b8aa8a', 1, 10, -5.6, 4.6, 4.8, 7.0, 'none', 'A practical old landing, low storage rooms, moorings and a more open shore.'],
  ganesha: ['temple', '#cbb28c', 2, 12, -4.9, 3.5, 3.1, 7.4, 'ganesha', 'A compact neighbourhood shrine between working landings and larger palace walls.'],
  mehta: ['plaza', '#d3cbb9', 0, 9, -5.3, 4.7, 4.3, 7.5, 'none', 'Pale repaired plaster, ordinary rooms and a comparatively open modernised terrace.'],
  ram: ['temple', '#cdbb94', 3, 15, -4.3, 3.0, 2.7, 8.8, 'vishnu', 'Bathing ledges lead through successive terraces to temple lanes.'],
  jatara: ['palace', '#c8ac85', 4, 18, -3.8, 2.4, 2.3, 11.6, 'none', 'An older palace edge visually continuous with its Raja Gwalior neighbour.'],
  'raja-gwalior': ['palace', '#c7b391', 3, 17, -3.9, 2.8, 1.7, 12.4, 'none', 'A connected palace terrace with a different setback and balcony rhythm from adjoining Jatar.'],
  'mangala-gauri': ['temple', '#c8af8b', 5, 20, -3.5, 2.2, 2.9, 9.1, 'devi', 'Small shrines embedded in a densely built devotional neighbourhood.'],
  venimadhava: ['temple', '#d9cba9', 4, 19, -3.8, 2.5, 3.1, 9.7, 'vishnu', 'A temple neighbourhood close to Panchganga, with several levels of upper access.'],
  panchganga: ['arcade', '#c2b499', 6, 24, -3.1, 1.7, 0.9, 13.4, 'none', 'Stone chambers and arcaded terraces below the distinctive Alamgir skyline.'],
  durga: ['temple', '#cbad7d', 3, 17, -3.9, 2.9, 2.6, 9.5, 'devi', 'A clearly legible northern temple flight with a quieter bathing landing.'],
  brahma: ['monastery', '#dbd1b8', 4, 19, -3.7, 2.5, 2.1, 10.3, 'vishnu', 'Light monastic buildings above several layers of steps, connected with the Kashi Matha neighbourhood.'],
  'bundi-parakota': ['palace', '#bf996e', 5, 21, -3.2, 2.0, 1.0, 12.8, 'none', 'An older fortified-looking frontage, painted wall panels and high terraces.'],
  'shitala-north': ['temple', '#cbb691', 3, 16, -4.1, 3.1, 2.8, 8.4, 'devi', 'A small northern goddess frontage beside Bundi, distinct from the crowded southern namesake.'],
  lal: ['palace', '#c8ae8e', 2, 14, -4.6, 3.4, 3.7, 10.0, 'none', 'Domestic guesthouse scale, sheltered upper platforms and resting places.'],
  'hanuman-garhi': ['temple', '#c79d72', 4, 18, -3.8, 2.7, 2.3, 9.6, 'hanuman', 'A compact temple terrace linked to the Hanuman Garhi tradition.'],
  gai: ['plaza', '#bcae90', 1, 10, -5.4, 4.8, 5.1, 6.8, 'none', 'A worn, less monumental northern edge with broad, useful working surfaces.'],
  'badri-narayan': ['temple', '#d8c9a5', 3, 15, -4.2, 3.0, 3.2, 8.7, 'vishnu', 'A compact Vishnu shrine above a modest, quiet staircase.'],
  trilochan: ['temple', '#c6b58e', 4, 19, -3.6, 2.4, 2.0, 10.2, 'shiva', 'Rustic plaster and layered access around the three-eyed Shiva temple neighbourhood.'],
  gola: ['workyard', '#b6a586', 0, 8, -6.1, 5.2, 5.5, 6.2, 'none', 'A ferry and transport landing, with lower buildings and room for boats and work.'],
  nandeshwar: ['temple', '#c7b796', 2, 13, -4.8, 3.7, 3.8, 7.8, 'shiva', 'A small community frontage with a narrow upper walk and a modest shrine.'],
  sakka: ['workyard', '#bdaf95', 1, 9, -5.8, 4.9, 5.0, 6.7, 'none', 'Broad washermen\'s surfaces, drying cloth and a low, useful river edge.'],
  teliyanala: ['workyard', '#b5a183', 0, 10, -5.5, 4.5, 4.6, 7.1, 'none', 'Simple working buildings and practical, unadorned access to the water.'],
  'naya-phuta': ['workyard', '#c8bea8', 2, 12, -4.9, 4.0, 4.1, 7.3, 'none', 'An irregular repaired frontage mixing old stone with newer pale plaster.'],
  prahlad: ['temple', '#d0b892', 4, 18, -4, 2.7, 2.6, 9.9, 'vishnu', 'Several sacred forms above the northern steps, with room for a small shaded gathering.'],
  rani: ['palace', '#d0bea1', 3, 16, -4.2, 3.0, 2.0, 11.3, 'none', 'A final substantial residence overlooking a more open northern stretch.'],
  raj: ['bridge', '#b7b0a0', 1, 10, -5.5, 4.5, 5.0, 8.0, 'none', 'A working ferry setting, a widening horizon and the railway bridge spanning the river.'],
  'adi-keshav': ['temple', '#d5c5a2', 2, 14, -4.6, 3.7, 4.0, 9.2, 'vishnu', 'A quieter Vishnu precinct at the northern confluence, with more sky and space around the buildings.'],
} as const satisfies Record<GhatId, ProfileSeed>;

export function ghatProfile(id: GhatId): GhatProfile {
  const [plan, color, level, upperSteps, walkFrom, walkTo, setback, height, deity, note] = profiles[id];
  return {
    plan, color, level, upperSteps, walkFrom, walkTo, setback, height, deity, note,
    upperTread: upperSteps >= 20 ? 0.70 : upperSteps >= 16 ? 0.77 : 0.85,
  };
}
