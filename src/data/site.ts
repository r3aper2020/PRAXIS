export const site = {
  name: 'Praxis RPT',
  fullName: 'Praxis Rapid Prototyping Technologies',
  legalName: 'Praxis RPT',
  /** The configured public address (astro.config.mjs, PUBLIC_SITE_URL); no trailing slash. */
  url: (import.meta.env.SITE as string).replace(/\/+$/, ''),
  email: 'contact@praxis-rpt.com',
  tagline: 'Try your idea before you build it.',
  secondLine: 'Innovation without the wait.',
  description:
    'Praxis RPT turns business ideas into working, interactive software prototypes in days rather than months. Rapid prototyping as a service, starting at $995.',
  /** Proof points under the home hero, value first. The asterisk is explained right under them. */
  facts: [
    { value: '$995', label: 'Starting Sprint price' },
    { value: '3–5 days*', label: 'Typical Sprint delivery' },
    { value: 'Engineer-built', label: 'Experienced software engineers' },
    { value: 'Your code', label: 'Ownership upon payment' },
  ],
  factsNote: '*Business days, for appropriately scoped Prototype Sprints, from scope approval and payment.',
};

export const nav = [
  { label: 'Services', href: '/services' },
  { label: 'Use Cases', href: '/use-cases' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'How It Works', href: '/how-it-works' },
  { label: 'Methodology', href: '/methodology' },
  { label: 'Showcase', href: '/showcase' },
  { label: 'About', href: '/about' },
];

export const footerColumns = [
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'How It Works', href: '/how-it-works' },
      { label: 'Methodology', href: '/methodology' },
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
      { label: 'Use Cases', href: '/use-cases' },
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

/**
 * The two ways to start a conversation (see /contact). The form sends both to
 * the site's inquiry endpoint when PUBLIC_INQUIRY_ENDPOINT is set (normally
 * /api/inquiry, a Cloud Function behind a Hosting rewrite); otherwise ideas go
 * as an email draft. The discovery call is booked directly in Cal.com when
 * PUBLIC_CAL_LINK is set (the public booking link); without it the call action
 * is honestly a request rather than a booking.
 */
const calLink = import.meta.env.PUBLIC_CAL_LINK || '';
const inquiryEndpoint = import.meta.env.PUBLIC_INQUIRY_ENDPOINT || '';
export const contact = {
  calLink,
  endpoint: inquiryEndpoint,
  idea: { label: 'Tell us your idea', href: '/contact' },
  call: { label: calLink ? 'Book a discovery call' : 'Request a discovery call', href: '/contact?intent=call' },
  work: { label: 'Explore our work', href: '/showcase' },
};
