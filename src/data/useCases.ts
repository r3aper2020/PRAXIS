/**
 * Who Praxis helps, for the /use-cases page. Each segment links to existing
 * showcase concepts (all fictional demonstrations) and to the contact form
 * with ?usecase=<id>, which the form shows as context and sends along.
 * Keep claims to what the services and terms already say: no customers,
 * results, certifications or new commercial terms.
 */

export type UseCaseId = 'operations' | 'product' | 'innovation' | 'consulting' | 'founders';

export interface UseCase {
  id: UseCaseId;
  /** Who this is for, as a short label (navigation, form context). */
  short: string;
  audience: string;
  headline: string;
  intro: string;
  problems: string[];
  helps: string;
  examples: string[];
  /** Existing showcase projects, with why each is relevant here. */
  projects: { slug: string; why: string }[];
  cta: { label: string; href: string };
  secondary?: { label: string; href: string };
}

export const useCases: UseCase[] = [
  {
    id: 'operations',
    short: 'Operations',
    audience: 'Business owners and operations leaders',
    headline: 'Imagine a better way to run your business.',
    intro:
      'When the way work really gets done lives in spreadsheets, inboxes and people’s heads, it is hard to see what is happening, let alone improve it.',
    problems: [
      'Critical processes run on spreadsheets',
      'Information scattered across email and chat',
      'Repetitive manual steps nobody has time to fix',
      'Little visibility into what is open, late or stuck',
      'Software you pay for that does not fit how you work',
    ],
    helps:
      'We build a working version of the tool you have in mind, on realistic data, so you and your team can try it before committing to custom development or a costly software purchase. Sometimes the answer is that an off-the-shelf product will do, and that is worth knowing too.',
    examples: ['Internal request management', 'Operational dashboards', 'Employee onboarding', 'Inventory tracking', 'Customer management', 'Approval workflows'],
    projects: [
      { slug: 'operations-request-manager', why: 'One shared list for repair, supply and safety requests. The $995 Sprint example you can try.' },
      { slug: 'peopleops', why: 'Onboarding, time off and reviews in one place instead of spreadsheets.' },
      { slug: 'fieldpilot', why: 'Scheduling and dispatch for a team that works on the road.' },
    ],
    cta: { label: 'Explore an operational improvement', href: '/contact?usecase=operations' },
    secondary: { label: 'Try the $995 Sprint example', href: '/showcase/operations-request-manager' },
  },
  {
    id: 'product',
    short: 'Product teams',
    audience: 'Product and engineering teams',
    headline: 'Explore new ideas without disrupting your roadmap.',
    intro: 'Your engineers are committed to production work. The ideas that could shape next year still need someone to try them.',
    problems: [
      'Engineering capacity already committed to the roadmap',
      'Feature ideas that need stakeholder buy-in first',
      'Uncertainty about whether a proposed feature will be used',
      'Technical concepts that are hard to explain in a document',
      'A backlog of experiments nobody gets to',
    ],
    helps:
      'We add a prototyping capability alongside your team, not instead of it. Your engineers stay on production commitments while we turn a candidate feature or product into something stakeholders can click through. Once it is paid for, you receive the source code and notes on the decisions made, so your team can use the prototype as a reference when they build.',
    examples: ['Feature concepts for user testing', 'Internal developer and data tools', 'Alternative workflows to compare', 'Clickable specs for stakeholder reviews'],
    projects: [
      { slug: 'visionforge', why: 'Internal tooling for a research team: datasets, labeling and experiments in one view.' },
      { slug: 'realtorpro', why: 'An industry-specific mobile product, shaped around an agent’s working day.' },
    ],
    cta: { label: 'Tell us your product idea', href: '/contact?usecase=product' },
    secondary: { label: 'How we build', href: '/methodology' },
  },
  {
    id: 'innovation',
    short: 'Innovation teams',
    audience: 'Enterprise innovation teams',
    headline: 'Turn your innovation backlog into working experiments.',
    intro: 'There are more ideas than capacity to explore them, and the ones that reach leadership often arrive as slides.',
    problems: [
      'More ideas than resources to explore them',
      'Concepts that are hard to show leadership',
      'Long internal development and approval cycles',
      'Uncertainty about emerging technologies',
      'Little capacity to experiment across departments',
    ],
    helps:
      'An innovation partnership gives you a defined amount of prototyping capacity each month. Submit ideas as they come up and we prototype them in priority order. Each one ends with something leadership can try and a clear decision to make: pursue it, change it or stop.',
    examples: ['Department-level process experiments', 'Decision-support and planning tools', 'Emerging technology on your own use cases', 'Concepts for leadership reviews'],
    projects: [
      { slug: 'scenariolab', why: 'A planning model leadership can question live.' },
      { slug: 'hyperion-ops', why: 'One operating picture across missions, assets and supply.' },
      { slug: 'crestview-capital', why: 'A firm-wide view of every client relationship.' },
    ],
    cta: { label: 'Explore an innovation partnership', href: '/contact?usecase=innovation&interest=partner' },
    secondary: { label: 'See partnership plans', href: '/services#partnerships' },
  },
  {
    id: 'consulting',
    short: 'Consulting firms',
    audience: 'Consulting and advisory firms',
    headline: 'Show your clients the solution, not just the recommendation.',
    intro: 'A recommendation is easier to act on when the client can see it working.',
    problems: [
      'Recommendations that are hard to picture',
      'Reliance on slides and static diagrams',
      'Proposed workflows that are difficult to demonstrate',
      'Little in-house software prototyping capability',
    ],
    helps:
      'We can turn a proposed process, operating model or tool into a working prototype on realistic data, so your client experiences the future state instead of imagining it. It gives the conversation something concrete to react to before anyone commits to implementation.',
    examples: ['Future-state process walkthroughs', 'Operating model and planning tools', 'Client-facing dashboards', 'Workflow concepts for transformation programs'],
    projects: [
      { slug: 'scenariolab', why: 'Assumptions a client can change, with the impact shown live.' },
      { slug: 'peopleops', why: 'A proposed HR process the client can click through.' },
    ],
    cta: { label: 'Discuss a client concept', href: '/contact?usecase=consulting&intent=call' },
    secondary: { label: 'How it works', href: '/how-it-works' },
  },
  {
    id: 'founders',
    short: 'Founders',
    audience: 'Founders and entrepreneurs',
    headline: 'Experience your product before funding its development.',
    intro: 'Early on, every dollar and every week counts, and the hardest part is knowing what to build first.',
    problems: [
      'Uncertainty about product direction',
      'A limited initial budget',
      'An idea that is hard to explain to investors or partners',
      'Development quotes that commit you to months of work',
      'User workflows nobody has tried yet',
    ],
    helps:
      'A focused Prototype Sprint gives you a working version of the core idea to put in front of early users, advisors and potential investors. It cannot guarantee funding or product-market fit, but it gives you real feedback and a clearer plan before you commit to a full build.',
    examples: ['A first version of the core workflow', 'Demos for investor and partner conversations', 'Early user testing', 'Scope planning for a first release'],
    projects: [
      { slug: 'cheerconnect', why: 'A mobile app concept for coaches and families.' },
      { slug: 'fieldpilot', why: 'A product concept a company could sell to service businesses.' },
    ],
    cta: { label: 'Tell us your idea', href: '/contact?usecase=founders&interest=sprint' },
    secondary: { label: 'See Sprint pricing', href: '/pricing' },
  },
];

/** Labels the contact form shows for ?usecase=... */
export const useCaseLabels: Record<string, string> = Object.fromEntries(useCases.map((u) => [u.id, u.audience]));
