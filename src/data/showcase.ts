import type { ImageMetadata } from 'astro';
import hyperion from '../assets/showcase/hyperion-ops.png';
import fieldpilot from '../assets/showcase/fieldpilot.png';
import peopleops from '../assets/showcase/peopleops.png';
import crestview from '../assets/showcase/crestview-capital.png';
import visionforge from '../assets/showcase/visionforge.png';
import scenariolab from '../assets/showcase/scenariolab.png';
import cheerconnect from '../assets/showcase/cheerconnect.png';
import realtorpro from '../assets/showcase/realtorpro.png';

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
};

export const projects: Project[] = [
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
  },
];

export const categories = Array.from(new Set(projects.map((p) => p.category)));
export const industries = Array.from(new Set(projects.map((p) => p.industry)));
