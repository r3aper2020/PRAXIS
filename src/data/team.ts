import type { ImageMetadata } from 'astro';

/**
 * The people behind Praxis, shown on the About page only when this list has
 * entries. Add someone only with information they have supplied and approved:
 * no placeholders, stock photos, invented credentials or employers.
 *
 * To add a person:
 *   1. Put their photo in src/assets/team/ (a real, recent photo; square or
 *      4:5 works best, at least 600px wide) and import it below.
 *   2. Add an entry. Everything except name, role and bio is optional.
 *
 * Example (do not uncomment without real, approved details):
 *   import jane from '../assets/team/jane.jpg';
 *   { name: 'Jane Doe', role: 'Founder and principal engineer', photo: jane,
 *     bio: 'Two or three sentences about their engineering background.',
 *     focus: ['Software architecture', 'Internal tools'],
 *     philosophy: 'One sentence in their own words.',
 *     linkedin: 'https://www.linkedin.com/in/...' }
 */
export interface TeamMember {
  name: string;
  role: string;
  bio: string;
  photo?: ImageMetadata;
  /** Technical interests or areas of focus. */
  focus?: string[];
  /** A short statement in the person's own words. */
  philosophy?: string;
  linkedin?: string;
}

export const team: TeamMember[] = [];
