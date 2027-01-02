import type { Component } from 'svelte';
import MeadowFrame from './frames/MeadowFrame.svelte';
import { MEADOW, type FrameProps, type Pad } from './frames/meadow.ts';
import BooksFrame from './frames/BooksFrame.svelte';
import PandaFrame from './frames/PandaFrame.svelte';
import SwordsFrame from './frames/SwordsFrame.svelte';
import { BOOKS } from './frames/books.ts';
import { PANDA } from './frames/panda.ts';
import { SWORDS } from './frames/swords.ts';
import { SHADOW_PAD } from './geometry.ts';

/** Border looks for the hint panel. `pad` widens the window margin around the bubble for borders larger than SHADOW_PAD. */
export const PET_SKINS = [
  { id: 'leaf', label: 'Viền hoa lá', frame: MeadowFrame, pad: MEADOW.pad },
  { id: 'panda', label: 'Gấu trúc', frame: PandaFrame, pad: PANDA.pad },
  { id: 'swords', label: 'Tu tiên', frame: SwordsFrame, pad: SWORDS.pad },
  { id: 'books', label: 'Sách vở', frame: BooksFrame, pad: BOOKS.pad },
] as const satisfies readonly { id: string; label: string; frame: Component<FrameProps>; pad: Pad }[];

export type PetSkin = (typeof PET_SKINS)[number]['id'];

export const skinFrame = (id: PetSkin): Component<FrameProps> | undefined =>
  PET_SKINS.find((k) => k.id === id)?.frame;

/** The plain bubble's margin: room for its shadow on every side. */
export const PLAIN_PAD: Pad = { top: SHADOW_PAD, side: SHADOW_PAD, bottom: SHADOW_PAD };

/** Window margin around the bubble for the chosen skin, or PLAIN_PAD when Skin is off. */
export const skinPad = (id: PetSkin | undefined): Pad =>
  (id && PET_SKINS.find((k) => k.id === id)?.pad) || PLAIN_PAD;
