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
        q: 'What determines the final Sprint price?',
        a: 'The scope you approve. Sprints start at $995 for one clearly defined concept and its core functionality. More screens, workflows or complexity raise the price, and complex requests are scoped and priced individually. You see the final price in the written plan before you approve anything.',
      },
      {
        q: 'When am I billed?',
        a: 'A Sprint is paid when you approve the plan, before we start building; nothing is charged before that. Partnerships are billed upfront at the start of each monthly period. Approved additional hours are invoiced at your plan’s rate.',
      },
      {
        q: 'What is included in a Sprint?',
        a: 'One defined concept and its core functionality, built as an interactive prototype on realistic synthetic data; one round of changes within the approved scope; a demo walkthrough; and 30 days of hosting with a shareable link. An appropriately scoped Sprint is typically delivered in 3–5 business days after you approve the scope and pay.',
      },
      {
        q: 'How do monthly partnerships work?',
        a: 'You get a defined amount of capacity each month, your own request portal and regular strategy meetings. Submit ideas as they come up; we agree priorities with you, write a scope and hours estimate for each request, and the work draws on your monthly hours once you approve it.',
      },
      {
        q: 'What counts toward monthly capacity?',
        a: 'Service hours include discovery, meetings, planning, development, testing, revisions and documentation: all of the time an engineer spends on your requests, not only writing code. You can see hours used and remaining in your client workspace.',
      },
      {
        q: 'What happens if I need more capacity?',
        a: 'We tell you before it happens. Additional hours are estimated at your plan’s hourly rate ($150 on Innovation Partner, $140 on Innovation Lab, $125 at the base Embedded Innovation tier), need your approval before they are used, and depend on availability.',
      },
      {
        q: 'Can I upgrade or downgrade?',
        a: 'Talk to us about changing plans. Standard partnerships are month-to-month, so you are not locked into a size that no longer fits.',
      },
      {
        q: 'What happens to unused capacity?',
        a: 'It does not roll over: capacity resets each monthly period. If your demand is uneven, a Sprint per idea may suit you better, and we will say so.',
      },
      {
        q: 'Are there minimum commitments?',
        a: 'Not for a Sprint, which is a single engagement, or for standard partnerships, which run month-to-month with no long-term contract. Embedded Innovation is governed by a customized agreement.',
      },
      {
        q: 'How do I cancel?',
        a: "Standard partnerships can be canceled by either party with 30 days' written notice. Embedded Innovation follows the terms of its own agreement.",
      },
      {
        q: 'Who owns the delivered source code?',
        a: 'You do, once it is paid for. On full payment the prototype and its source code are assigned to you, and we hand over the source on request. Our own tooling and generic components remain ours, with a perpetual license for you to use any that appear in your deliverables.',
      },
      {
        q: 'Can I start with a Sprint and later become a monthly partner?',
        a: 'Yes. A Sprint is a focused way to start, and you can set up a partnership whenever you have a steady flow of ideas to explore.',
      },
    ],
  },
  {
    id: 'process',
    title: 'Process and security',
    items: [
      {
        q: 'How does the request process work?',
        a: 'You describe the idea, we clarify it on a short call or in writing, and you receive a written plan to review in your client workspace. Once you approve it, we build, and you can follow progress and message the team until the prototype is ready to try.',
      },
      {
        q: 'How do you handle confidentiality and security?',
        a: 'Concepts are treated as confidential from the first message, and we are happy to sign a mutual NDA before discovery. Prototypes use synthetic data, are hosted at private, unguessable links rather than behind a login (so share a link only with people who should see the prototype), and are taken offline after their hosting period unless you ask otherwise.',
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
        a: 'Yes. Prototypes are built with conventional, readable code on mainstream frameworks, with documentation of the architecture and decisions. Once it is paid for, the full source is yours and we hand it over on request.',
      },
    ],
  },
];

/** Subset shown on the Pricing page. */
export const pricingFaq = faqGroups.find((g) => g.id === 'engagements')!.items;
/** Subset shown on the Methodology page (8 questions). */
export const methodologyFaq = [
  ...faqGroups.find((g) => g.id === 'methodology')!.items,
  faqGroups.find((g) => g.id === 'process')!.items.find((f) => f.q.startsWith('How do you handle confidentiality'))!,
];
