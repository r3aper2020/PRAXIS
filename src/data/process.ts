/**
 * The public How It Works story: four steps, what a Sprint delivers, the
 * client workspace and a focused FAQ. Every statement here mirrors how the
 * platform actually works (Rapid-Prototype-App) and the terms page:
 * - the team writes a plan; the customer reviews, asks for changes or signs it
 *   off in the client workspace (their account is created when the plan is sent);
 * - a Sprint is paid at sign-off and building starts once it is paid; partnership
 *   work comes out of the monthly hours instead;
 * - one round of changes is included; further changes and extra hours are
 *   estimated and only done once approved;
 * - delivery is a hosted link (30 days); source code is yours on full payment and
 *   handed over on request.
 * Keep it that way: change the copy if the workflow changes, not the reverse.
 */

export interface ProcessStep {
  n: string;
  label: string;
  headline: string;
  body: string;
  listTitle?: string;
  list?: string[];
  notes: string[];
  links?: { label: string; href: string }[];
}

export const notNeeded = [
  'A technical specification',
  'A finished product plan',
  'Engineering expertise',
  'A development team',
  'A commitment to production development',
];

export const processSteps: ProcessStep[] = [
  {
    n: '01',
    label: 'Tell us your idea',
    headline: 'Start with an idea, not a specification.',
    body: 'Share a software concept, an operational problem, a workflow you want to improve, a new product feature or a technology you want to explore. A few sentences is enough. Send it through the short form, or ask for a discovery call if you would rather talk it through. An engineer reads it and helps you work out whether a prototype is the right next step.',
    notes: ['No payment, account or commitment is needed to start the conversation.'],
  },
  {
    n: '02',
    label: 'Approve your scope',
    headline: 'Know what you’re getting before we build.',
    body: 'We work with you to write a short plan. You review it in your client workspace, ask for changes if something is not right, and approve it when it is.',
    listTitle: 'The plan sets out',
    list: [
      'What the prototype is for',
      'The functionality it will demonstrate',
      'Assumptions and limitations',
      'What is included and what is not',
      'The price',
      'The expected delivery timeline',
    ],
    notes: [
      'A Prototype Sprint is paid when you approve the plan, and building starts once it is paid. Nothing is built or charged before you approve.',
      'In an innovation partnership, approved work comes out of your monthly hours instead.',
    ],
    links: [{ label: 'See pricing', href: '/pricing' }],
  },
  {
    n: '03',
    label: 'Experience your prototype',
    headline: 'Watch your idea become working software.',
    body: 'Experienced software engineers build what you approved, using our engineering methodology and in-house AI tooling. An appropriately scoped Prototype Sprint is typically ready to try in 3–5 business days after you approve the scope and pay.',
    listTitle: 'Along the way you can',
    list: [
      'Follow progress and previews as they arrive',
      'Message the engineering team directly',
      'Answer questions as they come up',
      'Try the working prototype and walk through it with us',
      'Ask for the included round of changes',
    ],
    notes: [
      'A prototype runs on realistic synthetic data to demonstrate an idea. It is not a production application: production sign-in, connections to your systems, security certification and deployment are only included when they are explicitly scoped.',
    ],
    links: [
      { label: 'How we build', href: '/methodology' },
      { label: 'See a $995 Sprint example', href: '/showcase/operations-request-manager' },
      { label: 'Try the interactive demo', href: '/demo/request-manager' },
    ],
  },
  {
    n: '04',
    label: 'Decide what’s next',
    headline: 'Move forward with evidence, not assumptions.',
    body: 'With working software in front of you and your stakeholders, the next decision gets easier.',
    listTitle: 'You might',
    list: [
      'Refine the concept',
      'Gather stakeholder feedback',
      'Present the idea internally',
      'Explore additional functionality',
      'Plan production development',
      'Hand the source code to your own engineers',
      'Decide not to pursue it',
      'Keep exploring through an innovation partnership',
    ],
    notes: [
      'Deciding not to go ahead is a useful result too: it can save the budget a full build would have cost. A prototype reduces uncertainty; it cannot guarantee that a product will succeed.',
      'Once it is paid for, the prototype and its source code are yours, and we hand over the source on request.',
    ],
  },
];

/** What a Sprint includes, and what needs its own scope. Mirrors the Sprint terms. */
export const deliverables = {
  included: [
    'A working, interactive prototype of the approved scope',
    'Realistic synthetic data',
    'One round of changes',
    'A walkthrough of the prototype',
    'A shareable hosted link for 30 days',
    'The source code: yours once paid for, handed over on request',
    'A clearer view of the idea and your next step',
  ],
  scopedSeparately: [
    'Further rounds of changes or new functionality',
    'Real data or connections to your systems',
    'Production sign-in, permissions and security hardening',
    'Deployment, hosting beyond 30 days or ongoing support',
  ],
};

/** What customers can do in the client workspace (as implemented in the platform's portal). */
export const workspace = [
  'Review your plan, ask for changes and approve it',
  'Message the engineering team, with screenshots, files and short videos',
  'See previews and the live prototype as they become available',
  'Ask for changes, and approve or decline any estimate for extra work',
  'Find your deliverables and invoices in one place',
  'Invite colleagues to follow along',
];

/** Focused questions for the How It Works page. Answers follow the terms; keep them consistent with faq.ts. */
export const processFaq = [
  {
    q: 'Do I need technical specifications?',
    a: 'No. A few sentences about the idea or the problem is enough. We write the plan with you, including the details a specification would normally cover.',
  },
  {
    q: 'What happens after I submit my idea?',
    a: 'An engineer reads it and replies by email, usually with a few questions or a suggested next step. If a prototype makes sense, we prepare a written plan for you to review. A discovery call is optional: you can talk it through or keep it in writing.',
  },
  {
    q: 'When do I pay?',
    a: 'For a Prototype Sprint, when you approve the plan, before we start building. Nothing is charged before that. Partnerships are billed at the start of each monthly period, and approved work comes out of your plan’s hours. Additional hours or scope changes are estimated first and only done once you approve them.',
  },
  {
    q: 'How long does a Prototype Sprint take?',
    a: 'An appropriately scoped Sprint is typically delivered in 3–5 business days after you approve the scope and pay. Larger or more complex ideas are scoped individually, and the plan states the expected timeline before you approve it.',
  },
  {
    q: 'Can I give feedback during development?',
    a: 'Yes. You can message the engineering team in your client workspace throughout, share screenshots or files, and answer questions as they come up. Once the prototype is ready to try, one round of changes is included.',
  },
  {
    q: 'What if I want to change the scope?',
    a: 'Before you approve, we simply update the plan. After approval, a change is written up with its own estimate, and nothing extra is done or charged unless you approve it. Changes beyond the included round are estimated at your plan’s hourly rate ($175 an hour for a Sprint).',
  },
  {
    q: 'Who owns the prototype and source code?',
    a: 'You do, once it is paid for. On full payment the prototype and its source code are assigned to you, and we hand over the source on request. We keep our own tooling and generic components, and you have a license to use any that appear in your code.',
  },
  {
    q: 'Is the prototype ready for production?',
    a: 'No. It is built to demonstrate and validate an idea on synthetic data. It is not hardened, load-tested or certified, and it does not include production sign-in, connections to your systems or deployment unless those are explicitly scoped. Turning it into a production system is separate, scoped work.',
  },
  {
    q: 'What happens if I decide not to pursue the idea?',
    a: 'Nothing more is required of you. Stopping after a prototype is a legitimate outcome: you have spent a Sprint rather than a development budget to find out. The prototype stays online for its 30 days, and the source code is still yours.',
  },
  {
    q: 'Can Praxis work alongside my existing engineering team?',
    a: 'Yes. We add a prototyping capability alongside your team, not instead of it. Your engineers stay on production commitments, and the prototype comes with conventional, readable code and notes on the decisions made, so they can take it from there.',
  },
];
