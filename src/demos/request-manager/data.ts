/**
 * Operations Request Manager: synthetic data for the Prototype Sprint
 * demonstration. Larkspur Components is a fictional manufacturer; every
 * person, request and place here is invented. Dates are stored relative to
 * the moment the demo is first opened (or reset), so the data always looks
 * current.
 */

export type Status = 'new' | 'in_progress' | 'waiting' | 'resolved';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type Team = 'facilities' | 'it' | 'purchasing' | 'safety' | 'fleet';

export interface Activity {
  at: string;
  who: string;
  text: string;
}

export interface OpsRequest {
  id: string;
  title: string;
  description: string;
  team: Team;
  location: string;
  priority: Priority;
  status: Status;
  requester: string;
  assignee: string | null;
  created: string;
  updated: string;
  due: string | null;
  activity: Activity[];
}

export const COMPANY = 'Larkspur Components';
export const CURRENT_USER = 'Sam Rivera';

export const STATUSES: { id: Status; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'resolved', label: 'Resolved' },
];

export const PRIORITIES: { id: Priority; label: string }[] = [
  { id: 'urgent', label: 'Urgent' },
  { id: 'high', label: 'High' },
  { id: 'normal', label: 'Normal' },
  { id: 'low', label: 'Low' },
];

export const TEAMS: { id: Team; label: string; lead: string }[] = [
  { id: 'facilities', label: 'Facilities', lead: 'Dana Whitcomb' },
  { id: 'it', label: 'IT & equipment', lead: 'Priya Natarajan' },
  { id: 'purchasing', label: 'Purchasing', lead: 'Marcus Oyelaran' },
  { id: 'safety', label: 'Health & safety', lead: 'Elena Brandt' },
  { id: 'fleet', label: 'Fleet & yard', lead: 'Tom Haskell' },
];

export const LOCATIONS = ['Main plant', 'Assembly hall B', 'North warehouse', 'Shipping dock', 'Office building', 'Quality lab'];

export const label = <T extends string>(list: { id: T; label: string }[], id: T) => list.find((x) => x.id === id)?.label ?? id;

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** [title, team, location, priority, status, requester, createdDaysAgo, updatedHoursAgo, dueInDays | null, description, assigned] */
type Seed = [string, Team, string, Priority, Status, string, number, number, number | null, string, boolean];

const SEED: Seed[] = [
  ['Forklift 3 hydraulic leak', 'fleet', 'North warehouse', 'urgent', 'in_progress', 'Luis Ortega', 2, 3, 0, 'Fluid pooling under forklift 3 after each shift. It has been tagged out; we are down to two forklifts on the warehouse floor.', true],
  ['Replace failed HVAC unit on mezzanine', 'facilities', 'Assembly hall B', 'high', 'waiting', 'Grace Liu', 9, 26, 3, 'Rooftop unit 4 tripped twice this week. The contractor has quoted the replacement; waiting on purchase approval before they can schedule it.', true],
  ['Label printer offline at packing station 2', 'it', 'Shipping dock', 'high', 'new', 'Andre Wallace', 0, 2, 1, 'The printer shows as offline in the shipping software. Packers are walking orders to station 1, which is slowing the afternoon wave.', false],
  ['Order replacement safety gloves (cut level A4)', 'purchasing', 'Main plant', 'normal', 'in_progress', 'Elena Brandt', 4, 20, 5, 'Stock of A4 gloves in sizes M and L is down to about two weeks. Same supplier as last order, 40 boxes of each size.', true],
  ['Wet floor near loading door 6', 'safety', 'Shipping dock', 'urgent', 'resolved', 'Kofi Mensah', 3, 50, null, 'Rain is getting in under door 6 and pooling in the walkway. Needs a mat and signage until the seal is fixed.', true],
  ['New starter laptops for quality team (x3)', 'it', 'Quality lab', 'normal', 'waiting', 'Hannah Kim', 12, 70, 6, 'Three new inspectors start on the 1st. They need laptops with the inspection software and access to the lab printer.', true],
  ['Annual fire extinguisher inspection', 'safety', 'Office building', 'normal', 'new', 'Elena Brandt', 1, 18, 14, 'Inspection tags on the office building extinguishers expire at month end. Book the usual vendor for all floors.', false],
  ['Dock leveller 2 not lowering fully', 'facilities', 'Shipping dock', 'high', 'in_progress', 'Andre Wallace', 5, 6, 2, 'Leveller 2 stops about 10 cm short. Trailers are being loaded from dock 1 and 3 only.', true],
  ['Restock first aid stations', 'safety', 'Main plant', 'low', 'resolved', 'Kofi Mensah', 15, 240, null, 'Monthly restock of the four first aid stations on the plant floor.', true],
  ['Badge reader at staff entrance intermittent', 'it', 'Office building', 'normal', 'in_progress', 'Grace Liu', 6, 30, 4, 'The reader at the staff entrance fails on the first tap about one time in five. Second tap usually works.', true],
  ['Quote for second pallet wrapper', 'purchasing', 'Shipping dock', 'normal', 'new', 'Luis Ortega', 1, 22, 10, 'Peak season volume is backing up at the single wrapper. Please get two or three quotes for a second semi-automatic unit.', false],
  ['Lighting out in aisle 14', 'facilities', 'North warehouse', 'normal', 'new', 'Nadia Petrova', 0, 5, 3, 'Three fixtures out in aisle 14 near the high racking. Pickers are using torches.', false],
  ['Box truck due for service', 'fleet', 'Main plant', 'normal', 'waiting', 'Tom Haskell', 7, 96, 2, 'Truck 2 is past its service interval. Waiting for the garage to confirm a date.', true],
  ['Compressed air leak at line 4', 'facilities', 'Assembly hall B', 'high', 'new', 'Samir Haddad', 0, 1, 1, 'Audible leak at the line 4 manifold. Pressure dropping at the end of the line.', false],
  ['Shared drive running out of space', 'it', 'Office building', 'low', 'new', 'Hannah Kim', 3, 60, 12, 'The quality drive is at 94%. Old inspection photos could probably be archived.', false],
  ['Replace worn anti-fatigue mats on line 2', 'purchasing', 'Assembly hall B', 'low', 'in_progress', 'Samir Haddad', 8, 120, 9, 'Mats at stations 4 to 7 are curling at the edges and becoming a trip hazard.', true],
  ['Near miss: pallet fell from racking', 'safety', 'North warehouse', 'urgent', 'in_progress', 'Nadia Petrova', 1, 4, 1, 'A partially wrapped pallet slid from level 3 in aisle 9 during put-away. Nobody was hurt. The aisle is closed until the racking is checked.', true],
  ['Yard gate sensor stuck open', 'fleet', 'Main plant', 'normal', 'resolved', 'Tom Haskell', 10, 150, null, 'Gate sensor was reading open with no vehicle present. Reset and cleaned.', true],
  ['Breakroom fridge not cooling', 'facilities', 'Office building', 'low', 'waiting', 'Grace Liu', 6, 100, 7, 'Fridge is warm. Waiting for the warranty repair visit.', true],
  ['Tablet for line 1 work instructions', 'it', 'Assembly hall B', 'normal', 'resolved', 'Samir Haddad', 14, 200, null, 'Line 1 needs a rugged tablet to show work instructions at the first station.', true],
  ['Pallet jack wheels replacement', 'fleet', 'Shipping dock', 'low', 'new', 'Kofi Mensah', 2, 40, 8, 'Two manual pallet jacks have flat-spotted wheels.', false],
  ['Monthly cleaning supplies order', 'purchasing', 'Main plant', 'low', 'resolved', 'Dana Whitcomb', 20, 300, null, 'Standing monthly order for cleaning supplies.', true],
  ['Leak in quality lab ceiling tile', 'facilities', 'Quality lab', 'high', 'in_progress', 'Hannah Kim', 2, 8, -1, 'Water staining on two ceiling tiles above the measuring bench. Equipment has been moved for now.', true],
  ['Ergonomic assessment for packing benches', 'safety', 'Shipping dock', 'normal', 'waiting', 'Andre Wallace', 11, 140, -2, 'Several packers report shoulder strain. Requesting an ergonomic assessment of bench heights.', true],
  ['Software licence renewal: CAD seats', 'purchasing', 'Office building', 'high', 'new', 'Priya Natarajan', 1, 12, 4, 'Two CAD seats expire next week. Engineering needs both renewed.', false],
  ['Wi-Fi dead spot by receiving', 'it', 'North warehouse', 'normal', 'in_progress', 'Nadia Petrova', 4, 28, -3, 'Scanners drop connection between receiving doors 1 and 2.', true],
];

const iso = (t: number) => new Date(t).toISOString();

/** The demo's starting data, dated relative to `now`. */
export function seedRequests(now = Date.now()): OpsRequest[] {
  return SEED.map(([title, team, location, priority, status, requester, createdAgo, updatedAgo, dueIn, description, assigned], i) => {
    const created = now - createdAgo * DAY - (i % 5) * HOUR;
    const updated = Math.max(created, now - updatedAgo * HOUR);
    const lead = TEAMS.find((t) => t.id === team)!.lead;
    const assignee = assigned ? lead : null;
    const activity: Activity[] = [{ at: iso(created), who: requester, text: 'Created the request' }];
    if (assigned) activity.push({ at: iso(created + (updated - created) * 0.3), who: CURRENT_USER, text: `Assigned it to ${lead}` });
    if (status !== 'new') activity.push({ at: iso(updated), who: lead, text: `Changed status to ${label(STATUSES, status)}` });
    return {
      id: `OR-${1001 + i}`,
      title,
      description,
      team,
      location,
      priority,
      status,
      requester,
      assignee,
      created: iso(created),
      updated: iso(updated),
      due: dueIn === null ? null : iso(now + dueIn * DAY),
      activity,
    };
  });
}
