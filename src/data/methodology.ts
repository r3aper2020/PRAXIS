export const toolingDoes = [
  'Context management',
  'Architecture consistency',
  'Code generation',
  'Requirements alignment',
  'Standards enforcement',
  'Development acceleration',
  'Code review',
  'Security review',
  'Validation',
];

export const principles = [
  {
    title: 'Human-led engineering',
    text: 'Engineers set the architecture, make the trade-offs and own the result. AI never decides what to build.',
  },
  {
    title: 'Proprietary tooling',
    text: 'Our own development tooling turns engineering intent into consistent, reviewable code far faster than hand-typing.',
  },
  {
    title: 'Responsible development',
    text: 'Synthetic data, business-grade AI terms, automated security review and a human reading every change.',
  },
  {
    title: 'Technical transparency',
    text: 'We explain how something was built, what it is good for and what it is not. No black boxes.',
  },
];

export const topics = [
  {
    n: '01',
    label: 'Experience first',
    headline: 'Engineers before AI.',
    paragraphs: [
      'The people building your prototype were shipping software long before generative AI existed. They have designed systems, run production incidents and inherited other people’s codebases. That experience is what decides whether a prototype is a believable demonstration or a fragile demo.',
      'We use AI to speed up decisions engineers make, not to replace the judgment behind them. Every prototype starts with a human reading your requirements and sketching an architecture that will survive the questions your stakeholders ask.',
    ],
  },
  {
    n: '02',
    label: 'Purpose-built technology',
    headline: 'Beyond the prompt.',
    paragraphs: [
      'Typing a request into a public chat tool produces something that looks like software. Producing software that holds together across twenty screens needs more: shared context, an enforced architecture, consistent conventions and checks that run every time.',
      'Praxis RPT has its own in-house AI-assisted development tooling for exactly this. It manages context across the whole codebase, generates code to our standards, aligns output with the approved requirements and runs review and validation steps before an engineer ever sees the result.',
    ],
  },
  {
    n: '03',
    label: 'Engineering discipline',
    headline: 'Speed without abandoning structure.',
    paragraphs: ['Moving quickly does not mean skipping the practices that make software trustworthy. Every prototype is built with:'],
    list: [
      'A consistent, documented architecture',
      'Version control from the first commit',
      'Typed, conventional code on mainstream frameworks',
      'Automated checks on every change',
      'Realistic synthetic data sets designed with the scenario in mind',
      'Accessibility and responsive layout as defaults',
      'Written notes on decisions and trade-offs',
      'Human review before anything is shared with you',
    ],
  },
  {
    n: '04',
    label: 'Human oversight',
    headline: 'AI assists. Engineers decide.',
    paragraphs: [
      'Accountability does not transfer to a model. An engineer is responsible for every prototype we deliver, and that responsibility shapes how the tooling is used.',
    ],
    contrast: {
      ai: {
        title: 'What AI does',
        items: ['Drafts code within an engineer-defined architecture', 'Generates synthetic data and test scenarios', 'Runs first-pass review and security checks', 'Produces documentation drafts'],
      },
      human: {
        title: 'What engineers do',
        items: ['Interpret the business question and scope the build', 'Design the architecture and data model', 'Review, test and approve every change', 'Present the prototype and stand behind it'],
      },
    },
  },
  {
    n: '05',
    label: 'Security and responsibility',
    headline: 'Security is a consideration, not an afterthought.',
    paragraphs: [
      'Prototypes use synthetic data wherever possible, which removes most of the risk before it exists. AI services are used under business terms that exclude training on your material, and confidential concepts are never pasted into consumer tools.',
      'We are equally clear about limits: prototypes are not production-ready and are not certified against any compliance standard. They demonstrate; they do not carry live customer data or traffic.',
    ],
  },
  {
    n: '06',
    label: 'Purpose-driven development',
    headline: 'Built to answer a question.',
    paragraphs: [
      'Every Sprint starts with the question the prototype must answer: will customers understand this, will the team use it, is this worth funding. We build only what is needed to answer it convincingly.',
      'That discipline is what keeps prices fixed and timelines short. It also produces better decisions, because the prototype shows the idea rather than every feature that could surround it.',
    ],
  },
  {
    n: '07',
    label: 'Our commitment',
    headline: 'Transparency throughout the process.',
    paragraphs: ['Working with us, you will always know:'],
    list: [
      'What is being built, in writing, before it is built',
      'How it is being built and which tools are involved',
      'Who is accountable for the work',
      'What the prototype is suitable for and what it is not',
      'How your information is handled',
      'What anything will cost before it is charged',
    ],
  },
];

/**
 * What each approach is designed for. Describe others neutrally: no claims
 * about their quality, cost or speed that Praxis cannot support.
 */
export const comparison = {
  columns: ['Self-service AI tools', 'Praxis RPT', 'Custom development'],
  rows: [
    { label: 'Designed for', cells: ['Building something yourself', 'Deciding whether an idea deserves a build', 'Building and running production software'] },
    { label: 'Who does the work', cells: ['You', 'Experienced engineers directing in-house AI tooling', 'Your team or a development partner'] },
    { label: 'Technical decisions', cells: ['Yours', 'Made, and accountable, by our engineers', 'Your team’s or your partner’s'] },
    { label: 'How work is defined', cells: ['As you go', 'A fixed scope you approve in writing', 'A project plan or product roadmap'] },
    { label: 'Review before delivery', cells: ['Whatever you put in place', 'Automated checks plus human review', 'Your team’s or your partner’s process'] },
    { label: 'What you end up with', cells: ['What you built', 'Working software and a clearer decision', 'A production system'] },
    { label: 'Getting started', cells: ['A subscription and your time', 'Sprints from $995', 'Scoped per project'] },
  ],
};
