export const site = {
  name: 'Praxis RPT',
  fullName: 'Praxis Rapid Prototyping Technologies',
  legalName: 'Praxis RPT',
  url: 'https://praxis-rpt.com',
  email: 'contact@praxis-rpt.com',
  tagline: 'Try your idea before you build it.',
  secondLine: 'Innovation without the wait.',
  description:
    'Praxis RPT turns business ideas into working, interactive software prototypes in days rather than months. Rapid prototyping as a service, starting at $995.',
  /** Proof points under the home hero. Keep consistent with plans.ts and the terms page. */
  facts: [
    { label: 'Prototype Sprints', value: 'From $995' },
    { label: 'Typical delivery', value: '3–5 business days' },
    { label: 'Built by', value: 'Experienced engineers' },
    { label: 'Source code', value: 'Yours, once paid for' },
  ],
};

export const nav = [
  { label: 'Services', href: '/services' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'How It Works', href: '/how-it-works' },
  { label: 'Our Methodology', href: '/methodology' },
  { label: 'Showcase', href: '/showcase' },
  { label: 'About', href: '/about' },
];

export const footerColumns = [
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'How It Works', href: '/how-it-works' },
      { label: 'Our Methodology', href: '/methodology' },
      { label: 'Contact', href: '/contact' },
    ],
  },
  {
    title: 'Services',
    links: [
      { label: 'Prototype Sprint', href: '/services#sprint' },
      { label: 'Innovation Partner', href: '/services#innovation-partner' },
      { label: 'Innovation Lab', href: '/services#innovation-lab' },
      { label: 'Embedded Innovation', href: '/services#embedded-innovation' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Pricing', href: '/pricing' },
      { label: 'Showcase', href: '/showcase' },
      { label: 'FAQ', href: '/faq' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy Policy', href: '/privacy' },
      { label: 'Terms of Service', href: '/terms' },
    ],
  },
];
