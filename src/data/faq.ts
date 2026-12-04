export type Faq = { q: string; a: string };
export type FaqGroup = { id: string; title: string; items: Faq[] };

export const faqGroups: FaqGroup[] = [
  {
    id: 'prototypes',
    title: 'Prototypes',
    items: [
      {
        q: 'What exactly is a working prototype?',
        a: 'Real software that runs in a browser: screens you can click through, forms that respond, data that updates, scenarios you can try. It is built to demonstrate how a product would work and feel, using synthetic data, so a decision can be made before a full build is funded.',
      },
      {
        q: 'How is this different from a mock-up or slide deck?',
        a: 'A mock-up shows what something might look like. A prototype shows what it does. People react very differently when they can actually try a flow, hit an edge case or hand the link to a colleague. That feedback is what you are paying for.',
      },
      {
        q: 'Can the prototype become the real product?',
        a: 'Sometimes parts of it can. Prototypes are built to answer a question quickly, not to carry production traffic, compliance or scale. You own the source code once it is paid for, and your engineers or a partner can use it as a starting point or a reference specification.',
      },
      {
        q: 'Do you use real customer data?',
        a: 'No. Prototypes run on realistic synthetic data by default. In the rare case that a demonstration genuinely needs a sample of real data, we agree that in writing first and handle it under a specific data agreement.',
      },
    ],
  },
  {
    id: 'engagements',
    title: 'Engagements and pricing',
    items: [
      {
        q: 'What does a Sprint include?',
        a: 'One defined concept and its core functionality, built as an interactive prototype on synthetic data; one minor revision cycle; a demo walkthrough; and 30 days of hosting with a shareable link. Pricing starts at $995, and an appropriately scoped Sprint is typically delivered in 3–5 business days after scope approval.',
      },
      {
        q: 'When do I pay?',
        a: 'After you approve the written requirements and before we start building. Nothing is charged before you sign off. Partnership retainers are billed upfront at the start of each period.',
      },
      {
        q: 'What happens past the included hours?',
        a: 'We tell you before it happens. Additional hours are estimated and need your approval first. They are billed at $175 an hour on a Sprint, $150 on Innovation Partner, $140 on Innovation Lab and $125 on Embedded Innovation.',
      },
      {
        q: 'Do unused hours roll over?',
        a: 'No. Partnership hours are a monthly capacity reserved for you, so they do not roll over. If you regularly have hours left, a smaller plan will suit you better and we will say so.',
      },
      {
        q: 'What counts as a service hour?',
        a: 'Discovery, meetings, planning, development, testing, revisions and documentation. In other words, all of the time an engineer spends on your requests, not only the time spent writing code.',
      },
      {
        q: 'Can I cancel a partnership?',
        a: "Yes. Partnerships run month-to-month and can be canceled with 30 days' notice. There are no long-term contracts.",
      },
    ],
  },
  {
    id: 'process',
    title: 'Process and security',
    items: [
      {
        q: 'How does the request process work?',
        a: 'You describe the idea, we clarify it on a short call or in writing, then you receive written requirements in the client portal. Once you approve them, the request moves through visible statuses from queued to in development to ready for review, so you always know where it stands.',
      },
      {
        q: 'Who owns the prototype?',
        a: 'You do. Once a Sprint or partnership period is paid for, the prototype and its source code are yours. We only show work in our showcase with permission, and the showcase examples on this site are fictional.',
      },
      {
        q: 'How do you handle confidentiality and security?',
        a: 'Concepts are treated as confidential from the first message, and we are happy to sign a mutual NDA before discovery. Prototypes use synthetic data, are hosted behind unguessable links and are taken offline after their hosting period unless you ask otherwise.',
      },
      {
        q: 'Can several people from my organization use the portal?',
        a: 'Yes. A partnership can have several users who submit requests, review requirements and try prototypes. Approvals and spending authority can be limited to named people.',
      },
    ],
  },
  {
    id: 'methodology',
    title: 'Methodology and AI',
    items: [
      {
        q: 'Is your software built entirely by AI?',
        a: 'No. Experienced engineers design the architecture, make the decisions and review every line. AI-assisted tooling accelerates the work in between. The result is software an engineer is accountable for, delivered faster than it used to be possible.',
      },
      {
        q: 'Why can you build so quickly?',
        a: 'Three reasons: a tightly scoped question instead of a product roadmap, synthetic data instead of integrations, and in-house development tooling that handles the repetitive parts of building a web application while engineers focus on the parts that matter.',
      },
      {
        q: 'Do you use the same AI tools as everyone?',
        a: 'We use leading models, but through our own development tooling, which manages context, enforces architecture and standards, and runs review and validation steps that public chat tools do not. The tooling is one of the main reasons the output is consistent.',
      },
      {
        q: 'Is my information shared with AI tools?',
        a: 'Requirements and code are processed by AI services under business terms that exclude training on your data. We do not paste confidential material into consumer tools, and synthetic data means your real records never enter the process.',
      },
      {
        q: 'Is AI-generated code reviewed?',
        a: 'Yes, by a human engineer, every time. Automated review and security checks run first; an engineer then reads, tests and takes responsibility for what ships.',
      },
      {
        q: 'Are prototypes production-ready?',
        a: 'No, and we say so clearly. Prototypes are built to demonstrate and validate. They are not hardened, certified or load-tested for production use. Turning one into a production system is a separate, scoped piece of work.',
      },
      {
        q: 'Can our engineers take over the prototype?',
        a: 'Yes. Prototypes are built with conventional, readable code on mainstream frameworks, with documentation of the architecture and decisions. Your team receives the full source once it is paid for.',
      },
    ],
  },
];

/** Subset shown on the Pricing page. */
export const pricingFaq = faqGroups.find((g) => g.id === 'engagements')!.items;
/** Subset shown on the Methodology page (8 questions). */
export const methodologyFaq = [
  ...faqGroups.find((g) => g.id === 'methodology')!.items,
  faqGroups.find((g) => g.id === 'process')!.items[2],
];
