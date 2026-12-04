import type { ImageMetadata } from 'astro';
import hyperion from '../assets/showcase/hyperion-ops.png';
import fieldpilot from '../assets/showcase/fieldpilot.png';
import peopleops from '../assets/showcase/peopleops.png';
import crestview from '../assets/showcase/crestview-capital.png';
import visionforge from '../assets/showcase/visionforge.png';
import scenariolab from '../assets/showcase/scenariolab.png';
import cheerconnect from '../assets/showcase/cheerconnect.png';
import realtorpro from '../assets/showcase/realtorpro.png';
import requestManager from '../assets/showcase/operations-request-manager.png';

export type Project = {
  slug: string;
  name: string;
  industry: string;
  category: string;
  kind: string;
  tagline: string;
  summary: string;
  problem: string;
  prototype: string;
  screens: string;
  capabilities: string[];
  tags: string[];
  image: ImageMetadata;
  /** What stakeholders could learn by trying it. */
  validates: string[];
  /** The decision someone could make after experiencing it. */
  decision: string;
  /** How big the concept is, in plain terms (no prices or estimates). */
  scope: Scope;
  /** An interactive demonstration anyone can open, when there is one. */
  demo?: string;
  featured?: boolean;
};

export type Scope = 'sprint' | 'larger' | 'partnership';

/**
 * Plain-language sizes, so a visitor can tell a single Sprint from a bigger
 * concept. These describe breadth only; actual scope, price and timing are
 * always agreed in writing before anything is approved.
 */
export const scopes: Record<Scope, { label: string; note: string }> = {
  sprint: {
    label: 'Sprint-sized',
    note: 'One focused workflow on a handful of connected screens: the kind of scope a single Prototype Sprint covers.',
  },
  larger: {
    label: 'Larger concept',
    note: 'Several connected workflows. A concept this size is usually explored over more than one Sprint, starting with the workflow that matters most.',
  },
  partnership: {
    label: 'Partnership-scale',
    note: 'A platform spanning several teams. Organizations typically grow something like this through an ongoing innovation partnership, one workflow at a time.',
  },
};

export const projects: Project[] = [
  {
    slug: 'operations-request-manager',
    name: 'Operations Request Manager',
    industry: 'Manufacturing and operations',
    category: 'Internal tools',
    kind: 'Prototype Sprint example',
    tagline: 'One focused workflow for internal operational requests',
    summary:
      'A fictional manufacturer sees every internal request in one place, finds and opens any of them, updates status and priority, and raises new ones. Built to the scope of a single Prototype Sprint, and you can try it.',
    problem:
      'Requests for repairs, equipment, supplies and safety fixes arrive by email, in spreadsheets and in chat. Nobody can see what is open, what is urgent or who owns it, and managers hear about overdue work when someone complains.',
    prototype:
      'The Operations Request Manager shows an overview of open, waiting and overdue work, a searchable request list with filters, a request detail view with its history, status and priority updates, and a form for raising a new request. It runs on synthetic requests for a fictional company.',
    screens: 'Overview, request list with search and filters, request detail, and new request form.',
    capabilities: [
      'Overview of open, in-progress, waiting and overdue requests',
      'Search and filters by status, priority and team',
      'Request detail with its activity history',
      'Status and priority updates',
      'Raising a new request',
    ],
    tags: ['Internal tool', 'Operations', 'Workflow', 'Dashboard'],
    image: requestManager,
    validates: [
      'Whether one shared list gives managers the visibility they lack today',
      'Whether staff could raise and update requests without training',
      'Which statuses, priorities and teams the real process needs',
    ],
    decision: 'Whether a centralized request system is worth funding as a production application, and what it would need beyond this one workflow.',
    scope: 'sprint',
    demo: '/demo/request-manager',
    featured: true,
  },
  {
    slug: 'hyperion-ops',
    name: 'Hyperion Ops',
    industry: 'Government, defense and logistics',
    category: 'Operations',
    kind: 'Enterprise software prototype',
    tagline: 'Operational intelligence and resource management',
    summary:
      'A command view of missions, assets, personnel and supply in one place, built to show how a dispersed operation could run from a single operating picture.',
    problem:
      'Operations teams coordinate missions, vehicles, people and supplies across spreadsheets, radio logs and separate systems. Leadership sees the state of things hours late, and small shortages become large problems before anyone connects them to a mission.',
    prototype:
      'Hyperion Ops demonstrates an operations overview with live readiness figures, a mission timeline with task phases, an asset register with utilisation, and a logistics view that links inventory levels to forecasted demand. Every figure is synthetic, but every screen behaves like the real tool would.',
    screens: 'Operations overview, mission detail with timeline, asset register, logistics inventory and supply trend.',
    capabilities: ['Mission planning and timeline tracking', 'Asset status and utilisation', 'Personnel availability', 'Inventory, reorder levels and supply forecasting', 'Map-based activity view'],
    tags: ['Dashboard', 'Logistics', 'Resource planning', 'Mapping'],
    image: hyperion,
    validates: [
      'Whether one operating picture answers the questions leadership asks every morning',
      'Which readiness and supply figures planners need side by side',
      'How missions, assets and stock should connect before any integration is funded',
    ],
    decision: 'Whether to fund integration with existing logistics and personnel systems, and which area to build first.',
    scope: 'partnership',
  },
  {
    slug: 'fieldpilot',
    name: 'FieldPilot',
    industry: 'Home and commercial services',
    category: 'Operations',
    kind: 'SaaS platform prototype',
    tagline: 'Field service management platform',
    summary:
      'Scheduling, dispatch, job tracking and invoicing for a services business with technicians on the road, shown as a product a company could sell or run itself.',
    problem:
      'Service companies juggle incoming jobs, technician calendars and customer updates by phone and text. Double bookings, idle technicians and lost paperwork are a daily cost, and owners have no clear view of what the week actually earned.',
    prototype:
      'FieldPilot shows a dispatcher’s day: a job board, technician schedules, drag-to-assign dispatch, job detail with checklists and photos, and a revenue summary. It demonstrates the complete loop from request to completed, invoiced job on synthetic customers and routes.',
    screens: 'Dispatch board, technician schedule, job detail and customer invoice summary.',
    capabilities: ['Job intake and scheduling', 'Technician dispatch and availability', 'Job checklists and status updates', 'Customer and invoice records', 'Revenue and utilisation reporting'],
    tags: ['SaaS', 'Scheduling', 'Dispatch', 'Invoicing'],
    image: fieldpilot,
    validates: [
      'Whether dispatchers can plan a day faster from one board than from calls and texts',
      'Whether technicians would use job checklists and photos in the field',
      'Whether the request-to-invoice loop is complete enough to sell or to run in-house',
    ],
    decision: 'Whether the concept is worth building as a commercial product, or as an internal tool first.',
    scope: 'larger',
  },
  {
    slug: 'peopleops',
    name: 'PeopleOps',
    industry: 'Human resources',
    category: 'Internal tools',
    kind: 'Internal business application',
    tagline: 'HR management platform',
    summary:
      'An internal people platform covering directory, onboarding, time off and reviews, built to show an HR team what replacing their spreadsheets could feel like.',
    problem:
      'Growing companies run HR on a mix of spreadsheets, email threads and a payroll system nobody likes. Onboarding steps get missed, time-off balances are disputed and managers cannot see their team’s status without asking.',
    prototype:
      'PeopleOps demonstrates an employee directory, onboarding checklists with owners and due dates, a time-off calendar with approvals and balances, and a lightweight review cycle. It shows the workflows end to end for a synthetic company of a few hundred people.',
    screens: 'People directory, onboarding tracker, time-off calendar and performance review.',
    capabilities: ['Employee directory and org structure', 'Onboarding task tracking', 'Time-off requests, approvals and balances', 'Review cycles and goals', 'Manager and HR dashboards'],
    tags: ['Internal tool', 'HR', 'Workflow', 'Approvals'],
    image: peopleops,
    validates: [
      'Whether managers and HR staff can find what they need without asking someone',
      'Whether onboarding checklists catch the steps that get missed today',
      'Which parts should replace spreadsheets first, and which can wait',
    ],
    decision: 'Whether to build a custom platform, buy an off-the-shelf HR system, or start with one module.',
    scope: 'partnership',
  },
  {
    slug: 'crestview-capital',
    name: 'Crestview Capital',
    industry: 'Financial services',
    category: 'Data and analytics',
    kind: 'Internal software platform',
    tagline: 'Financial advisory and wealth management dashboard',
    summary:
      'An advisor’s workspace for client portfolios, allocations and review meetings, showing how a firm could give every advisor the same clear picture of every client.',
    problem:
      'Advisors prepare for client meetings by pulling reports from several systems into a document. Portfolio drift, upcoming reviews and client questions live in different places, and the firm cannot easily see which clients need attention.',
    prototype:
      'Crestview Capital demonstrates a firm-level overview, a client list with portfolio value and risk profile, a client detail view with allocation, performance and holdings, and a meeting-preparation view. All figures are synthetic and no real market data is used.',
    screens: 'Firm overview, client book, portfolio detail with allocation and holdings, and review preparation.',
    capabilities: ['Client and household records', 'Portfolio allocation and performance views', 'Risk profile and drift indicators', 'Meeting preparation and notes', 'Firm-level book overview'],
    tags: ['Finance', 'Dashboard', 'Analytics', 'Client management'],
    image: crestview,
    validates: [
      'Whether one client view is enough for an advisor to prepare a review meeting',
      'Which drift and risk indicators advisors would trust and act on',
      'What firm leadership needs to see across the whole client book',
    ],
    decision: 'Whether to invest in connecting the workspace to real portfolio and client data.',
    scope: 'larger',
  },
  {
    slug: 'visionforge',
    name: 'VisionForge',
    industry: 'Artificial intelligence and machine learning',
    category: 'Data and analytics',
    kind: 'Research and data tooling prototype',
    tagline: 'Computer vision and dataset intelligence platform',
    summary:
      'A workbench for managing image datasets, labelling progress and model runs, built to show a research team how their tooling could look as one product.',
    problem:
      'Computer vision teams track datasets, annotation progress and experiment results across notebooks, shared drives and chat. Nobody can say quickly which dataset version trained which model, or where labelling is falling behind.',
    prototype:
      'VisionForge demonstrates a dataset catalogue with versions and class balance, an annotation progress view, an experiment tracker comparing model runs, and a sample explorer. Images and metrics are synthetic; the workflows are the point.',
    screens: 'Dataset catalogue, annotation progress, experiment comparison and sample explorer.',
    capabilities: ['Dataset versioning and class distribution', 'Annotation workflow tracking', 'Experiment and model-run comparison', 'Sample browsing and filtering', 'Team activity overview'],
    tags: ['AI/ML', 'Data tooling', 'Research', 'Analytics'],
    image: visionforge,
    validates: [
      'Whether researchers can trace which dataset version trained which model',
      'Whether annotation progress is visible enough to manage labelling work',
      'Which views belong in an internal tool, and which in an existing ML platform',
    ],
    decision: 'Whether to build the tooling in-house, extend an existing platform, or keep working as today.',
    scope: 'larger',
  },
  {
    slug: 'scenariolab',
    name: 'ScenarioLab',
    industry: 'Strategy and financial planning',
    category: 'Data and analytics',
    kind: 'Business intelligence prototype',
    tagline: 'Business planning and scenario simulation platform',
    summary:
      'A planning tool where a leadership team changes assumptions and watches revenue, cost and headcount projections respond, built to replace a fragile spreadsheet model.',
    problem:
      'Strategic plans live in a spreadsheet only one person understands. Comparing scenarios means copying tabs, and by the time the board asks “what if”, the answer takes a week.',
    prototype:
      'ScenarioLab demonstrates a driver-based model with adjustable assumptions, side-by-side scenario comparison, projected financial statements and a sensitivity view. It shows how a planning conversation could happen live, on synthetic numbers.',
    screens: 'Assumptions panel, scenario comparison, projected financials and sensitivity analysis.',
    capabilities: ['Driver-based planning model', 'Scenario creation and comparison', 'Revenue, cost and headcount projections', 'Sensitivity analysis', 'Board-ready summary views'],
    tags: ['Planning', 'Simulation', 'Finance', 'Business intelligence'],
    image: scenariolab,
    validates: [
      'Whether leadership can explore what-if questions live instead of waiting a week',
      'Which drivers and assumptions the planning model really needs',
      'Whether side-by-side scenarios make board conversations easier',
    ],
    decision: 'Whether to replace the planning spreadsheet with a maintained planning tool.',
    scope: 'larger',
  },
  {
    slug: 'cheerconnect',
    name: 'CheerConnect',
    industry: 'Youth sports and recreation',
    category: 'Customer-facing products',
    kind: 'Mobile application prototype',
    tagline: 'Youth sports and team management',
    summary:
      'A mobile app for coaches and parents covering schedules, rosters, payments and messaging, built to show a league what one app for everyone could be.',
    problem:
      'Coaches manage practices, competitions, fees and parent communication through group chats, paper forms and three different apps. Parents miss changes, payments are chased by hand and nobody has a current roster.',
    prototype:
      'CheerConnect demonstrates a team home screen, a schedule with RSVPs, roster and athlete profiles, fee tracking with payment status, and announcements. It runs as a mobile-sized web prototype with synthetic teams and families.',
    screens: 'Team home, schedule and RSVPs, roster and athlete profile, and fees overview.',
    capabilities: ['Schedules, events and RSVPs', 'Rosters and athlete profiles', 'Fee tracking and payment status', 'Announcements and messaging', 'Coach and parent views'],
    tags: ['Mobile', 'Consumer', 'Scheduling', 'Payments'],
    image: cheerconnect,
    validates: [
      'Whether coaches and parents would use one app instead of group chats and forms',
      'Whether schedules, RSVPs and fees belong in the same place',
      'Which features a first release needs to win over a league',
    ],
    decision: 'Whether the app is worth building for one league, or as a product for many.',
    scope: 'larger',
  },
  {
    slug: 'realtorpro',
    name: 'RealtorPro',
    industry: 'Real estate',
    category: 'Customer-facing products',
    kind: 'Mobile application prototype',
    tagline: 'Real estate and client management platform',
    summary:
      'A mobile workspace for agents covering listings, buyers, showings and follow-ups, built to show a brokerage how agents could run their day from a phone.',
    problem:
      'Agents work from their phones but their CRM, listing feed, calendar and notes are separate tools. Follow-ups slip, showings are double-booked and brokers cannot see pipeline health without a weekly call.',
    prototype:
      'RealtorPro demonstrates a listings view with status and activity, a client pipeline from lead to closing, a showing scheduler, and daily follow-up tasks. It is a mobile-sized web prototype on synthetic properties and clients.',
    screens: 'Listings, client pipeline, showing scheduler and daily follow-ups.',
    capabilities: ['Listing management and activity', 'Client pipeline and stages', 'Showing scheduling', 'Follow-up tasks and reminders', 'Broker pipeline overview'],
    tags: ['Mobile', 'CRM', 'Real estate', 'Scheduling'],
    image: realtorpro,
    validates: [
      'Whether agents can run their day from a phone with listings, clients and showings together',
      'Whether daily follow-up tasks keep leads from slipping',
      'What pipeline view a broker needs without a weekly call',
    ],
    decision: 'Whether the brokerage should build its own agent workspace or keep combining separate tools.',
    scope: 'larger',
  },
];

/** The Sprint example shown first on the showcase. */
export const featuredProject = projects.find((p) => p.featured)!;
/** Everything else, which the showcase grid lists and filters. */
export const otherProjects = projects.filter((p) => !p.featured);
export const categories = Array.from(new Set(otherProjects.map((p) => p.category)));
export const industries = Array.from(new Set(otherProjects.map((p) => p.industry)));

/**
 * What the featured example says about a Prototype Sprint. Illustrative only:
 * it mirrors the Sprint terms in plans.ts and never states hours or margins.
 */
export const sprintExample = {
  request: 'We want to explore a centralized system for tracking internal operational requests before investing in a full application.',
  scope: [
    'One focused business workflow: raising, finding and updating internal requests',
    'A small set of connected screens: overview, request list, request detail and new request',
    'Working interactions: search, filters, status and priority changes, new requests',
    'Realistic synthetic data for a fictional company',
    'One minor revision cycle and a demo walkthrough, as in every Sprint',
  ],
  evaluate: [
    'Whether the workflow matches how requests really arrive and get handled',
    'Whether employees could find their way around it without training',
    'Whether leadership gets the visibility it needs',
    'Whether the idea is worth developing further',
  ],
  excluded: ['Sign-in and permissions', 'Connections to email or other business systems', 'Notifications', 'A production database, hosting and security hardening'],
  note:
    'This is an illustrative example, not a quote. Every Sprint is scoped individually: scope, price and delivery date are agreed in writing before you approve anything, and features that look similar can need more or less work.',
};
