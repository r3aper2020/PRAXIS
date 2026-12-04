/**
 * Engagements and their commercial facts. Prices, capacity and rates must
 * match the platform's billing configuration (Rapid-Prototype-App
 * src/config/pricing.ts) and the terms page; only the positioning is ours.
 * Benefits are phrased from the existing service definitions, never added to
 * them. Capacity is stated as service hours, which (per the terms) include
 * discovery, meetings, planning, development, testing, revisions and
 * documentation.
 */

export type Plan = {
  id: string;
  kind: 'One-time' | 'Monthly';
  name: string;
  /** The outcome-led line that introduces the plan. */
  positioning: string;
  summary: string;
  price: string;
  priceNote: string;
  /** Who it tends to suit (Services page and the "which is right" guide). */
  audience: string[];
  /** "Choose this if..." on the Pricing page. */
  chooseIf: string[];
  /** What the engagement includes, from the existing service definitions. */
  features: string[];
  /** Capacity, shown after the benefits. */
  capacity: { label: string; value: string };
  extra: { label: string; value: string };
  cta: { label: string; href: string };
  highlight?: boolean;
  tag?: string;
  /** Numbers used by the pricing calculator (null = not a monthly plan). */
  calc: { base: number; hours: number; rate: number; custom?: boolean } | null;
};

export const plans: Plan[] = [
  {
    id: 'sprint',
    kind: 'One-time',
    name: 'Prototype Sprint',
    positioning: 'Experience one idea before investing in it.',
    summary: 'One focused idea, built as working software you can try, share and decide on before you fund further development.',
    price: 'From $995',
    priceNote: 'per Sprint',
    audience: ['Organizations with one idea to test', 'Teams that want to try Praxis first', 'Anyone with a focused problem or workflow to investigate'],
    chooseIf: ['You have one specific idea to explore', 'You want to try Praxis before an ongoing relationship', 'You have a focused problem or workflow to investigate'],
    features: [
      'A focused scope you approve in writing',
      'Functional, interactive software',
      'Realistic synthetic data',
      'Typical delivery in 3–5 business days after approval and payment',
      'One round of changes and a demo walkthrough',
      '30 days of hosting with a shareable link',
      'Source code that is yours once paid for, handed over on request',
    ],
    capacity: { label: 'Scope', value: 'One defined concept' },
    extra: { label: 'Additional approved work', value: '$175 / hr' },
    cta: { label: 'Tell us your idea', href: '/contact?interest=sprint' },
    calc: null,
  },
  {
    id: 'innovation-partner',
    kind: 'Monthly',
    name: 'Innovation Partner',
    positioning: 'Your on-demand prototyping team.',
    summary: 'A standing way to explore ideas as they come up, with engineers who already know your business and no new vendor to find for each one.',
    price: '$2,500',
    priceNote: 'a month',
    audience: [
      'Established small and mid-sized businesses',
      'Product teams with occasional experiments',
      'Operations leaders with recurring workflow ideas',
      'Businesses without their own prototyping resources',
    ],
    chooseIf: ['You regularly spot new ideas or operational improvements', 'You need occasional but consistent engineering support', 'You want an ongoing prototyping capability'],
    features: [
      'Several prototype requests within your monthly capacity',
      'A monthly strategy meeting to agree what to explore next',
      'Priority scheduling',
      'Your own request portal',
    ],
    capacity: { label: 'Reserved capacity', value: '20 service hours a month' },
    extra: { label: 'Additional approved hours', value: '$150 / hr' },
    cta: { label: 'Explore a partnership', href: '/contact?interest=partner' },
    highlight: true,
    tag: 'Recommended starting partnership',
    calc: { base: 2500, hours: 20, rate: 150 },
  },
  {
    id: 'innovation-lab',
    kind: 'Monthly',
    name: 'Innovation Lab',
    positioning: 'An innovation capability across your organization.',
    summary: 'For a pipeline of ideas from more than one team: weekly prioritization, a managed portfolio of prototypes and room to run several initiatives.',
    price: '$5,000',
    priceNote: 'a month',
    audience: [
      'Organizations with a recurring pipeline of ideas',
      'Product organizations exploring several initiatives',
      'Several departments asking for software improvements',
      'Innovation teams that need consistent experimentation capacity',
    ],
    chooseIf: ['Several teams or initiatives need to experiment', 'You have a growing pipeline of software ideas', 'You need more sustained prototyping capacity'],
    features: [
      'Everything in Innovation Partner',
      'Support for several departments',
      'Weekly strategy meetings to prioritize the pipeline',
      'Higher scheduling priority',
      'A managed portfolio of your prototypes',
      'Strategic technology guidance',
    ],
    capacity: { label: 'Reserved capacity', value: '40 service hours a month' },
    extra: { label: 'Additional approved hours', value: '$140 / hr' },
    cta: { label: 'Discuss your innovation needs', href: '/contact?interest=lab' },
    calc: { base: 5000, hours: 40, rate: 140 },
  },
  {
    id: 'embedded-innovation',
    kind: 'Monthly',
    name: 'Embedded Innovation',
    positioning: 'Extend your organization’s innovation capacity.',
    summary: 'Sustained prototyping capacity aligned with your strategic priorities, across business units, under an agreement shaped around your organization.',
    price: 'From $10,000',
    priceNote: 'a month',
    audience: [
      'Larger organizations with sustained innovation needs',
      'Organizations exploring several strategic initiatives',
      'Product and engineering departments needing more prototyping capacity',
      'Businesses building a repeatable innovation program',
    ],
    chooseIf: ['Innovation is an ongoing strategic priority', 'You need substantial recurring capacity', 'You want prototyping closely aligned with your priorities'],
    features: [
      'Everything in Innovation Lab',
      'Collaboration across multiple business units',
      'An innovation roadmap shaped around your priorities',
      'Help building your own internal innovation capability',
      'A customized agreement, including your security requirements',
    ],
    capacity: { label: 'Reserved capacity', value: 'From 80 service hours a month' },
    extra: { label: 'Additional approved hours', value: '$125 / hr at the base tier' },
    cta: { label: 'Discuss an embedded partnership', href: '/contact?intent=call&interest=embedded' },
    calc: { base: 10000, hours: 80, rate: 125, custom: true },
  },
];

export const sprintPlan = plans[0];
export const partnershipPlans = plans.slice(1);

/**
 * How partnership capacity works, from the terms and the platform's
 * behavior. Anything the terms do not define (plan changes, proration,
 * concurrency limits) is deliberately not stated here.
 */
export const capacityFacts = [
  { title: 'Prioritized with you', text: 'Your strategy meetings set what to explore next, so the most important questions come first.' },
  { title: 'Every request scoped and approved', text: 'Each idea gets a written scope and an hours estimate you approve before work starts.' },
  { title: 'What draws on capacity', text: 'Service hours cover discovery, meetings, planning, development, testing, revisions and documentation.' },
  { title: 'Visible as you go', text: 'Hours used and remaining are shown in your client workspace.' },
  { title: 'Several requests at once', text: 'More than one request can be in progress, as long as it fits your available capacity.' },
  { title: 'When you need more', text: 'Additional hours are estimated at your plan’s rate, need your approval before they are used, and depend on availability.' },
  { title: 'No rollover', text: 'Unused hours do not carry over. Capacity resets each monthly period.' },
  { title: 'Billing and notice', text: 'Billed upfront at the start of each period. Standard partnerships are month-to-month with 30 days’ notice; Embedded Innovation follows its own agreement.' },
];

export const prototypeKinds = [
  { title: 'Internal tools', examples: ['Operations dashboards and admin consoles', 'Approval flows, request queues, back-office workflows'] },
  { title: 'Customer-facing products', examples: ['SaaS product concepts and onboarding flows', 'Client portals, booking and self-service experiences'] },
  { title: 'Data and analytics', examples: ['Reporting and KPI views on realistic synthetic data', 'Scenario models, forecasts and what-if simulators'] },
  { title: 'AI-assisted workflows', examples: ['Copilots, document and ticket triage, summarization', 'Search and recommendation experiences'] },
  { title: 'Process digitization', examples: ['Spreadsheet and email processes turned into software', 'Field, inspection and intake workflows'] },
  { title: 'Pitch and funding support', examples: ['A clickable product to show investors or a board', 'Demonstrations for grant and partnership conversations'] },
];
