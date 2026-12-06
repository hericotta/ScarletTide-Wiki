import type { PageServerLoad } from './$types';
import { getCharacters, getMeta, getStory } from '#lib/server/data';

export const load: PageServerLoad = () => {
  const meta = getMeta();
  const characters = getCharacters()
    .slice()
    .sort((a, b) => (b.rareLevel ?? 0) - (a.rareLevel ?? 0) || a.id - b.id)
    .slice(0, 6);
  const story = getStory()
    .filter((entry) => entry.kind === 'crew-topic' || entry.kind === 'avg' || entry.kind === 'letter')
    .slice(-6)
    .reverse();
  return { meta, characters, story };
};
