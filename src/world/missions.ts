import type { OutfitId } from './Traveler';
import type { Relic } from './relics';

export const COSTUMES = [
  { id: 'traveler', name: 'Scholar', detail: 'Red sweatshirt and school bag', pieces: 0, color: '#bd302e' },
  { id: 'weaver', name: 'Weaver', detail: 'Indigo kurta and a silk scarf', pieces: 0, color: '#7e93ff' },
  { id: 'racer', name: 'Kite racer', detail: 'Scarlet racing jacket and cap', pieces: 1, color: '#ff5b50' },
  { id: 'captain', name: 'Captain', detail: 'Navy frock coat and tricorn', pieces: 3, color: '#60b8d9' },
  { id: 'prince', name: 'Sky prince', detail: 'Gold embroidery and a turban', pieces: 6, color: '#ffcf68' },
] as const;

export const NAVIK_COSTUMES = [
  { id: 'street', name: 'Streetwear', detail: 'Leather jacket and burgundy hoodie', pieces: 0, color: '#79283d' },
  ...COSTUMES,
] as const;

export function availableCostume(id: unknown, count: number, relic?: Relic): OutfitId | undefined {
  const navik = relic !== undefined;
  const fit = (navik ? NAVIK_COSTUMES : COSTUMES).find(fit => fit.id === id);
  if (!fit) return;
  if (navik && id === 'captain') return relic === 'helm' ? 'captain' : undefined;
  if (id === 'street' && relic === 'helm') return;
  const cost = navik && id === 'prince' ? 70 : fit.pieces;
  return count >= cost ? fit.id : undefined;
}

export type Vehicle = 'boat' | 'car' | 'bike' | 'ship' | 'carpet';

// Each mission owns a stretch of the cloth, not a pickup count. A piece found
// early stays woven, but it cannot stand in for a missing piece at another ghat.
export const MISSIONS = [
  {
    end: 1, title: 'The Yellow Line', outfit: 'traveler', vehicle: 'boat',
    where: 'Assi / The Ganga',
    objective: 'Drive the motorboat through three gold gates at dawn.',
    adi: 'That yellow thread in the water. Is it moving?',
    b2: 'It’s your kite string. It found you, Adi. If we lose it, we lose the way back.',
    line: 'Take the wheel. Hold forward and steer through all three gold gates. The last one holds our first piece.',
  },
  {
    end: 2, title: 'The Other Sky', outfit: 'racer', vehicle: 'car',
    where: 'Ganga Mahal / Ring Road',
    objective: 'Switch to dusk and drive the Kite through three blue gates.',
    adi: 'Your car just unlocked itself. Why is the road empty?',
    b2: 'You’re looking at the wrong sky. My last message to Mum is still out there, stuck at sunset.',
    line: 'Switch to dusk. Drive through the three blue gates on the Ring Road. We need that message.',
  },
  {
    end: 3, title: 'The Rewa Echo', outfit: 'weaver', vehicle: 'bike',
    where: 'Rewa / Riverside promenade',
    objective: 'Cycle to the gold signal at dawn and ring the bell.',
    adi: 'I can’t hear words. Just a bicycle bell. Twice.',
    b2: 'That’s how Mum called me home. I used to answer from the steps at Rewa.',
    line: 'Pedal along the river at dawn. When the gold signal lights up, ring your bell. Let’s tell her I’m still here.',
  },
  {
    end: 6, title: 'The Black Pearl', outfit: 'captain', vehicle: 'ship',
    where: 'Tulsi / Deep water',
    objective: 'Sail through the moons and sun at Tulsi, Bhadaini and Janaki.',
    adi: 'We rang a bell and a pirate ship answered?',
    b2: 'The Black Pearl. Mum embroidered that ship on my school bag. It’s carrying three pieces of our way home.',
    line: 'Take the helm. Sail through each gate and match its sky. Blue means dusk, gold means dawn. Then we can go ashore.',
  },
  {
    end: 9, title: 'Ring Road Relay', outfit: 'racer',
    where: 'Anandamayi / Back on land',
    adi: 'The ship left a pattern on my sleeve. Three holes in a row.',
    b2: 'Fill them and we can read the first line of the way out. You can go anywhere now.',
    objective: 'Finish row one: Anandamayi, Bachraj and Jain.',
    line: 'The trail splits. One piece is on the Ring Road. Drive past it in the right sky, then park and follow my compass back to the river.',
  },
  {
    end: 18, title: 'Signals from the Fort', outfit: 'prince',
    where: 'Nishadraj / The fort lights',
    adi: 'Did that window just blink back at us?',
    b2: 'Someone outside the game is trying to answer. The next row will bring the signal closer.',
    objective: 'Finish row two, from Nishadraj to Dandi.',
    line: 'The fort lights blink in time with my voice. Follow the second row past the fort. If you take the carpet, land on flat ground.',
  },
  {
    end: 27, title: 'The Red Steps', outfit: 'weaver',
    where: 'Hanuman / The dye trail',
    adi: 'I found a red thread. It doesn’t look like the others.',
    b2: 'I know that dye. Follow it and we’ll find the part of the map the game rubbed out.',
    objective: 'Finish row three, from Hanuman to Narad.',
    line: 'Mum taught me this pattern. Red and white, just like the steps at Kedar. Weave the third row and see what comes through.',
  },
  {
    end: 36, title: 'A Window Home', outfit: 'captain',
    where: 'Raja / Palace windows',
    adi: 'That light. I left my desk lamp on.',
    b2: 'Then your room is still there. We can use the windows to line up the two worlds.',
    objective: 'Finish row four, from Raja to Munshi.',
    line: 'I can see a window in the cloth. Your desk, your books, even that missing minus sign. Follow the palace fronts to finish row four.',
  },
  {
    end: 45, title: 'Borrowed Time', outfit: 'racer',
    where: 'Ahilyabai / A borrowed minute',
    adi: 'It was five forty when I woke up. Is it still morning out there?',
    b2: 'If we can get the clock here to match yours, the door might stay open long enough for two.',
    objective: 'Finish row five, from Ahilyabai to Phuta.',
    line: 'The clock on your desk just moved! The fifth row runs past the old observatory. Pick up every piece before we try the door.',
  },
  {
    end: 54, title: 'The Long Way Round', outfit: 'weaver',
    where: 'Nepali / The detour',
    adi: 'The thread turns away from the water here.',
    b2: 'We’re guests in these lanes. There’s another path behind the houses. We won’t leave a gap.',
    objective: 'Finish row six, from Nepali to Bhonsale.',
    line: 'Keep the quiet steps clear. Two pieces of this row are up on the road. Use my shortcut to reach the footpath.',
  },
  {
    end: 63, title: 'The Bargain', outfit: 'prince',
    where: 'Naya / A private message',
    adi: 'You went quiet. What did the game say to you?',
    b2: 'It knows what I miss. It even got the sound of the bell right.',
    objective: 'Finish row seven, from Naya to Panchganga.',
    line: 'The game just offered me a way out. One seat, it said. I turned it down. Keep going, Adi. Finish the seventh row.',
  },
  {
    end: 72, title: 'A Second Door', outfit: 'captain',
    where: 'Durga / In the border',
    adi: 'You could have gone home. Why didn’t you?',
    b2: 'Because you noticed the loose thread. Pull it. See how the border folds in half?',
    objective: 'Finish row eight, from Durga to Trilochan.',
    line: 'Look closely. There’s a second door hiding in the border. Weave the eighth row. I’ll hold the first one open.',
  },
  {
    end: 81, title: 'Nobody Left Behind', outfit: 'weaver',
    where: 'Gola / First light',
    adi: 'If we open both doors together, the game can’t choose between us.',
    b2: 'Then we need all eighty-one pieces. Not one missing stitch.',
    objective: 'Complete the last row, from Gola to Adi Keshav.',
    line: 'One last row. Fill every gap, even the one by the bridge. When the kite comes loose, we go together. Promise?',
  },
].map((mission, index, all) => ({
  ...mission, vehicle: mission.vehicle as Vehicle | undefined,
  start: all[index - 1]?.end ?? 0, number: String(index + 1).padStart(2, '0'),
}));

export type Mission = typeof MISSIONS[number];
