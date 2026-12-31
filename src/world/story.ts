/** The story modes a panel or prompt can belong to. */
export type StoryKind = 'peepal' | 'bridge' | 'lamp' | 'carpet' | 'bike' | 'door' | 'change';

/** A key hint: the keys to press and what they do. */
export interface StoryKey {
  keys: readonly string[];
  label: string;
}

/** The HUD panel for a story in progress: a climb, a ride, a flight. */
export interface StoryPanel {
  kind: StoryKind;
  eyebrow: string;
  title: string;
  status: string;
  keys: readonly StoryKey[];
}

/** Something a key would start right here, shown as a prompt. */
export interface StoryOffer {
  kind: StoryKind;
  eyebrow: string;
  title: string;
  key: string;
}
