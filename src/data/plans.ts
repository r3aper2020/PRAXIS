export type Plan = {
  id: string;
  kind: 'One-time' | 'Monthly';
  name: string;
  purpose: string;
  price: string;
  priceNote: string;
  included: { label: string; value: string };
  extra: { label: string; value: string };
  features: string[];
  cta: string;
  href: string;
  highlight?: boolean;
  tag?: string;
  /** Numbers used by the pricing calculator (null = custom). */
  calc: { base: number; hours: number; rate: number; custom?: boolean } | null;
};

export const plans: Plan[] = [
  {
    id: 'sprint',
    kind: 'One-time',
    name: 'Prototype Sprint',
    purpose: 'Validate one idea with a working prototype',
    price: 'From $995',
    priceNote: 'per project',
    included: { label: 'Included', value: '1 concept' },
    extra: { label: 'Additional hours', value: '$175 / hr' },
    features: [
      'One defined concept and its core functionality',
      'An interactive working prototype',
      'Synthetic data by default',
      'One minor revision cycle',
      'Demo walkthrough',
      '30 days of hosting with a shareable link',
      'Typical delivery in 3–5 business days after scope approval',
    ],
    cta: 'Start a Sprint',
    href: '/contact?interest=sprint',
    calc: null,
  },
  {
    id: 'innovation-partner',
    kind: 'Monthly',
    name: 'Innovation Partner',
    purpose: 'A standing prototyping capability for one team',
    price: '$2,500',
    priceNote: 'a month',
    included: { label: 'Included', value: '20 hours / mo' },
    extra: { label: 'Additional hours', value: '$150 / hr' },
    features: [
      'Multiple prototype requests within capacity',
      'Monthly strategy meeting',
      'Priority scheduling',
      'Dedicated request portal',
    ],
    cta: 'Become a Partner',
    href: '/contact?interest=partner',
    highlight: true,
    tag: 'Recommended starting partnership',
    calc: { base: 2500, hours: 20, rate: 150 },
  },
  {
    id: 'innovation-lab',
    kind: 'Monthly',
    name: 'Innovation Lab',
    purpose: 'Prototyping capacity across several departments',
    price: '$5,000',
    priceNote: 'a month',
    included: { label: 'Included', value: '40 hours / mo' },
    extra: { label: 'Additional hours', value: '$140 / hr' },
    features: [
      'Everything in Innovation Partner',
      'Support for several departments',
      'Weekly strategy meetings',
      'Higher priority scheduling',
      'Dedicated prototype portfolio',
      'Strategic technology guidance',
    ],
    cta: 'Build a Lab',
    href: '/contact?interest=lab',
    calc: { base: 5000, hours: 40, rate: 140 },
  },
  {
    id: 'embedded-innovation',
    kind: 'Monthly',
    name: 'Embedded Innovation',
    purpose: 'An innovation function embedded in your enterprise',
    price: 'From $10,000',
    priceNote: 'a month',
    included: { label: 'Included', value: 'From 80 hours / mo' },
    extra: { label: 'Additional hours', value: '$125 / hr (customized)' },
    features: [
      'Everything in Innovation Lab',
      'Enterprise-level collaboration',
      'Multiple business units',
      'Customized innovation roadmap',
      'Internal capability development',
      'Customized agreements and security requirements',
    ],
    cta: 'Talk to us',
    href: '/contact?intent=call&interest=embedded',
    calc: { base: 10000, hours: 80, rate: 125, custom: true },
  },
];

export const partnershipTerms = [
  { title: 'Billed upfront', text: 'Retainers are billed upfront at the start of each period.' },
  { title: 'No rollover', text: 'Unused hours do not roll over to the next period.' },
  { title: 'Approval first', text: 'Additional hours are only worked after you approve them in writing.' },
  { title: 'Month-to-month', text: "Partnerships run month-to-month and can be canceled with 30 days' notice." },
  {
    title: 'What counts as a service hour',
    text: 'Service hours include discovery, meetings, planning, development, testing, revisions and documentation.',
  },
];

export const prototypeKinds = [
  { title: 'Internal tools', examples: ['Operations dashboards and admin consoles', 'Approval flows, request queues, back-office workflows'] },
  { title: 'Customer-facing products', examples: ['SaaS product concepts and onboarding flows', 'Client portals, booking and self-service experiences'] },
  { title: 'Data and analytics', examples: ['Reporting and KPI views on realistic synthetic data', 'Scenario models, forecasts and what-if simulators'] },
  { title: 'AI-assisted workflows', examples: ['Copilots, document and ticket triage, summarization', 'Search and recommendation experiences'] },
  { title: 'Process digitization', examples: ['Spreadsheet and email processes turned into software', 'Field, inspection and intake workflows'] },
  { title: 'Pitch and funding support', examples: ['A clickable product to show investors or a board', 'Demonstrations for grant and partnership conversations'] },
];
