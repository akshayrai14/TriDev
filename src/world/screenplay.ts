import type { Mission } from './missions';
import type { Leg } from './navik';
import type { Relic } from './relics';
import { WHIRLPOOL_GATES } from './navik';

export type Shot = 'wake' | 'deck' | 'desk' | 'invite' | 'alarm' | 'sleep' | 'together' | 'pattern' | 'pact'
  | 'establish' | 'partner' | 'route' | 'return' | 'door' | 'home'
  | 'panorama' | 'approach' | 'helm' | 'landing' | 'drum' | 'eyes' | 'reply' | 'vow' | 'crossing'
  | 'breach' | 'silk' | 'undertow' | 'surface' | 'weave' | 'takeoff' | 'stillness' | 'rise' | 'heart'
  | 'ignition' | 'wheel'
  | 'blade' | 'lantern' | 'keeper' | 'glass' | 'packed' | 'depart' | 'drift' | 'cast' | 'ladder';

export interface Playback {
  seconds: number;
  progress: number;
  level: number;
  sample(): void;
}

export interface Scene {
  shot: Shot;
  clip: string;
  speaker?: 'Adi' | 'B2' | 'Kaka' | 'Meera';
  duration?: number;
  line: string;
  where: string;
  time?: string;
  action?: string;
}

export const RIVER_PRELUDE = 6.8;
export const NAMO: readonly Scene[] = [
  { shot: 'panorama', clip: '', line: '', duration: RIVER_PRELUDE, where: 'Ganga / North bank' },
  { shot: 'approach', clip: 'navik-dawn', speaker: 'B2', time: '05:40', where: 'Ganga / North bank',
    line: 'Adi? Hey. Open your eyes. That’s Namo Ghat. You know it, don’t you?' },
  { shot: 'helm', clip: 'navik-boat', speaker: 'Adi', time: '05:41', where: 'Malviya Bridge',
    line: 'I was in my room. Doing a JEE paper. I signed up for this game… Change Your Reality.' },
  { shot: 'landing', clip: 'navik-step', speaker: 'B2', time: '05:42', where: 'Namo Ghat',
    line: 'And it said, come back at sunrise. Yeah. It told me that, too. Mind the step.' },
  { shot: 'drum', clip: 'navik-drum', speaker: 'Adi', time: '05:42', where: 'Namo Ghat / Three taps',
    line: 'Wait. That beat… Dad taps it on my desk when I fall asleep on my books.' },
  { shot: 'eyes', clip: 'navik-eyes', speaker: 'B2', time: '05:42', where: 'Namo Ghat',
    line: 'Look at me, Adi. You’re in the game. There’s a diamond at each ghat. All 81… that’s your way home.' },
  { shot: 'reply', clip: 'navik-alone', speaker: 'Adi', time: '05:42', where: 'Namo Ghat',
    line: 'Hang on. If you’re stuck here too… why don’t we go together?' },
  { shot: 'vow', clip: 'navik-vow', speaker: 'B2', time: '05:42', where: 'Namo Ghat',
    line: 'I’m Bittu. Your Navik. I can guide you, but you have to do this bit on your own.' },
  { shot: 'crossing', clip: 'navik-key', speaker: 'B2', time: '05:43', where: 'Namo Ghat / The first key',
    line: 'I found this key in my boat the morning I woke up. It keeps pointing to the other side.' },
];

const JOURNEY: Record<Leg, readonly Scene[]> = {
  bridge: [
    { shot: 'establish', clip: 'navik-kite', speaker: 'Adi', time: '01 / 01', where: 'Sandbank / Malviya Bridge',
      line: 'That’s my kite on the bonnet. Wait… that beat again. It’s right behind me.' },
    { shot: 'breach', clip: 'navik-break', speaker: 'B2', time: '01 / 01', where: 'Malviya Bridge / The missing span',
      line: 'The last time I heard that sound, half the bridge went into the river.' },
    { shot: 'route', clip: 'navik-drive', speaker: 'B2', time: '01 / 01', where: 'Cross to Namo Ghat',
      line: 'Adi, bring the car across. I’ll be right here, by the first diamond.', action: 'Drive' },
  ],
  lanes: [
    { shot: 'establish', clip: 'navik-lanes', speaker: 'B2', time: '01 / 02', where: 'The old lanes',
      line: 'You made it! Come on, I know this gali. We used to race home from school down here.', action: 'Explore' },
    { shot: 'blade', clip: 'navik-blade', speaker: 'Adi', where: 'Sakka / Three notches',
      line: 'Hey! That monkey’s got my red thread. What’s it tied to? Is that… a sword?' },
  ],
  road: [
    { shot: 'ignition', clip: '', line: '', duration: 2.65, where: 'Sakka / The end of the lane' },
    { shot: 'lantern', clip: 'navik-lantern', speaker: 'B2', time: '02 / 01', where: 'Ring Road / The Brass Lantern',
      line: 'Three notches on the hilt. Kaka carved those. He sits outside the pawn shop, by the little gold mandir.' },
    { shot: 'route', clip: 'navik-road', speaker: 'B2', where: 'Ring Road / Southbound',
      line: 'Look for the brass lantern on your left. I left something there the night the river took my boat.', action: 'Drive' },
  ],
  ghats: [
    { shot: 'depart', clip: 'navik-cargo', speaker: 'Kaka', time: '02 / 02', where: 'Ring Road / The Kite',
      line: 'Take the car south. When you hear two bells, follow the steps down to the water.' },
    { shot: 'drift', clip: 'navik-river', speaker: 'B2', where: 'Along the ghats',
      line: 'Shh. Hear that? That’s our doorbell. Why’s it coming from the river?' },
    { shot: 'cast', clip: 'navik-naya', speaker: 'Adi', where: 'Naya Ghat / The last step',
      line: 'Naya Ghat. That’s the name on the cork. Bittu… the sails are moving inside the glass.' },
  ],
  ship: [
    { shot: 'wheel', clip: '', line: '', duration: 2.45, where: 'Naya Ghat / The helm' },
    { shot: 'establish', clip: 'navik-sails', speaker: 'Adi', time: '03 / 01', where: 'The Black Pearl',
      line: 'Bittu, you sailed this thing on your own? How did you ever find your way back?' },
    { shot: 'silk', clip: 'navik-silk', speaker: 'B2', time: '03 / 01', where: 'The Black Pearl / A promise',
      line: 'Mum used to say, if you ever get lost, follow the gold thread. I never knew what she meant.' },
    { shot: 'undertow', clip: 'navik-eddies', speaker: 'B2', time: '03 / 01', where: 'The undertow',
      line: 'It’s gone quiet again. Even the birds. They know something we don’t.' },
    { shot: 'route', clip: 'navik-captain', speaker: 'B2', time: '03 / 01', where: 'Pirate power unlocked',
      line: 'Your turn, Captain. Feel the wind in the cloth. The ferries won’t stop for us.', action: 'Take the helm' },
  ],
  flight: [
    { shot: 'surface', clip: '', line: '', duration: 4.6, where: 'Beyond the second whirlpool' },
    { shot: 'weave', clip: 'navik-weave', speaker: 'Adi', where: 'The quarterdeck / Three taps',
      line: 'Bittu? That beat again. It’s coming from under my feet.' },
    { shot: 'takeoff', clip: 'navik-takeoff', speaker: 'B2', where: 'The gold thread',
      line: 'Mum’s gold thread! Hold on, Adi! The rug is lifting you right off the deck!' },
    { shot: 'establish', clip: 'navik-fly', speaker: 'B2', time: '03 / 02', where: 'Flight unlocked',
      line: 'There! Those rings above the ghats. Follow them all the way to Assi.', action: 'Fly' },
  ],
  shadow: [
    { shot: 'stillness', clip: 'navik-bells', speaker: 'B2', time: '03 / Finale', where: 'Assi / A voice from home',
      line: 'Two bells. That’s Mum calling me home. Adi, if that key only works once, promise you’ll use it.' },
    { shot: 'rise', clip: 'navik-shadow', speaker: 'Adi', time: '03 / Finale', where: 'Assi Nala / Confluence',
      line: 'No, Bittu. We go together. Wait! Something’s coming out of Assi Nala. It has the last diamond!' },
    { shot: 'heart', clip: 'navik-heart', speaker: 'B2', time: '03 / Finale', where: 'The Ganga monster',
      line: 'Adi, your sword! The three marks are burning. I’m right here. We do this together.', action: 'Fight' },
  ],
};

const SHOP_SCENES: readonly Scene[] = [
  { shot: 'keeper', clip: 'navik-kaka', speaker: 'Kaka', where: 'The Brass Lantern / Kaka Baba',
    line: 'That blade once cut my boat free. Take this coin, beta. Bittu’s ship is the Black Pearl. Look for black sails.' },
  { shot: 'glass', clip: 'navik-meera', speaker: 'Meera', where: 'The Brass Lantern / Meera',
    line: 'Three ships. One coin buys you one bottle. Take it to Naya Ghat and give her back to the river.' },
];
const BOARD_SCENE: readonly Scene[] = [
  { shot: 'ladder', clip: 'navik-ladder', speaker: 'B2', where: 'The Black Pearl / At anchor',
    line: 'She’s waiting for you. Can you see the ladder on this side?' },
];

export function navikChapter(leg: Leg, count: number, relic?: Relic): readonly Scene[] {
  const scenes = JOURNEY[leg];
  if (leg === 'lanes' && relic === 'sword') return scenes.slice(0, 1);
  if (leg === 'road' && relic === 'parked') return SHOP_SCENES;
  if (leg === 'road' && relic === 'bottle') return [{ shot: 'packed', clip: '', duration: 1.8, line: '', where: 'The Brass Lantern' }];
  if (leg === 'ghats' && relic === 'afloat') return BOARD_SCENE;
  if (leg === 'flight' && count > 70) return scenes.slice(-1);
  if (leg === 'road' && count > 20) return scenes.slice(1);
  return leg === 'ship' && !WHIRLPOOL_GATES.some(gate => gate >= count)
    ? scenes.filter(scene => scene.shot !== 'undertow') : scenes;
}

export const OPENING: readonly Scene[] = [
  {
    shot: 'wake', clip: 'wake', speaker: 'B2', time: '05:40', where: 'Assi / On the Ganga',
    line: 'Adi. Hey, open your eyes. Look at me. It’s Bittu. You’re on my boat. What’s the last thing you remember?',
    action: 'Tell her',
  },
  {
    shot: 'deck', clip: 'deck', speaker: 'Adi', time: '05:40', where: 'Player one / Adi',
    line: 'The Ganga? No. I was in my room. I was trying to fix a minus sign.',
  },
  {
    shot: 'desk', clip: 'desk', speaker: 'Adi', time: '23:41', where: 'Assi / The night before',
    line: 'One more JEE paper. Then IIT, computer science… and I can finally build that game about Banaras.',
    action: 'Scroll the web',
  },
  {
    shot: 'invite', clip: 'invite', speaker: 'Adi', time: '23:48', where: 'Adi’s room / An invitation',
    line: 'Change Your Reality? Wait. That’s my lane. That’s my kite on the wire. I lost it this afternoon!',
    action: 'Register as Adi',
  },
  {
    shot: 'alarm', clip: 'alarm', speaker: 'Adi', time: '00:01', where: 'Adi’s room / Alarm set',
    line: 'Unlocks at sunrise? Five forty? Even my tuition class starts later than that.',
    action: 'Go to sleep',
  },
  {
    shot: 'sleep', clip: 'sleep', speaker: 'B2', time: '00:02', where: 'Incoming call / Unanswered',
    line: 'Adi? Oh no. Don’t fall asleep. That’s how it gets you.',
  },
  {
    shot: 'together', clip: 'together', speaker: 'B2', time: '05:40', where: 'Assi / Eleven days later for B2',
    line: 'I clicked that link eleven days ago. Your sunrise, my sunset. This boat is the only place our skies touch.',
  },
  {
    shot: 'pattern', clip: 'pattern', speaker: 'B2', time: '18:20', where: 'B2’s sky / The way home',
    line: 'Look at the river. It’s a pattern, like the silk my mum weaves. Eighty-one pieces, one at each ghat. Put them together and a door opens.',
  },
  {
    shot: 'pact', clip: 'pact', speaker: 'Adi', time: '05:40', where: 'Assi / Two players connected',
    line: 'It says only one player can leave. Well, we’ll have to change that rule. Both of us, or neither.',
    action: 'Take the wheel',
  },
];

export function chapter(mission: Mission): Scene[] {
  const { number, where } = mission;
  return [
    { shot: 'establish', clip: 'adi-' + number, speaker: 'Adi', line: mission.adi, where },
    { shot: 'partner', clip: 'b2-' + number, speaker: 'B2', line: mission.b2, where },
    { shot: 'route', clip: 'mission-' + number, speaker: 'B2', line: mission.line, where, action: 'See controls' },
  ];
}

export const ENDING: readonly Scene[] = [
  {
    shot: 'return', clip: 'return', speaker: 'B2', time: '06:11', where: 'Adi Keshav / The last stitch',
    line: 'Eighty-one. Your door is open, Adi. Don’t let go of the yellow string.',
  },
  {
    shot: 'door', clip: 'door', speaker: 'Adi', time: '06:12', where: 'Assi / The desk lamp',
    line: 'My room. The same paper. I fixed that minus sign. Bittu? Can you hear me?',
  },
  {
    shot: 'home', clip: 'home', speaker: 'B2', time: '06:12', where: 'Downstairs / Two bells',
    line: 'Open the door, engineer. You promised we’d build a game. This time, nobody gets left behind.',
    action: 'Open the door',
  },
];

export const HOMECOMING: readonly Scene[] = [
  { shot: 'return', clip: 'navik-turn', speaker: 'B2', time: '06:11', where: 'Assi Nala / The last diamond',
    line: 'Eighty-one. You did it. Adi, that key… it turned twice.' },
  { shot: 'door', clip: 'navik-wake', speaker: 'Adi', time: '06:12', where: 'Assi / The desk lamp',
    line: 'My JEE paper. I’m back in my room. Bittu? Please tell me you made it.' },
  { shot: 'home', clip: 'navik-home', speaker: 'B2', time: '06:12', where: 'Downstairs / Two bells',
    line: 'I’m downstairs, engineer. Bring a pencil. Let’s make a game where nobody gets left behind.', action: 'Open the door' },
];
