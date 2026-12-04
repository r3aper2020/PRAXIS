export const steps = [
  {
    n: '01',
    time: 'Day 0',
    title: 'Tell us your idea',
    text: 'A few lines through the form is enough. If you already know you want to talk, you can ask for a discovery call straight away.',
  },
  {
    n: '02',
    time: '30 minutes',
    title: 'Discovery call',
    text: 'We come with questions about the problem, who it is for and what a useful demonstration would show. We also explain exactly what a Sprint includes and costs.',
  },
  {
    n: '03',
    time: '1–2 days after the call',
    title: 'Requirements and sign-off',
    text: 'You receive written requirements to review in the client portal: goal, screens, data, what is out of scope. Ask for changes, then sign off and pay. Nothing is built or charged before that.',
  },
  {
    n: '04',
    time: '3–5 business days',
    title: 'Build',
    text: 'We build an interactive prototype on realistic synthetic data. Progress is visible in the portal throughout.',
  },
  {
    n: '05',
    time: '30 minutes',
    title: 'Demo',
    text: 'A walkthrough where you click through the prototype yourself, try the scenarios and give feedback.',
  },
  {
    n: '06',
    time: '1–2 days',
    title: 'Revision',
    text: 'One round of changes is included. Anything beyond it is estimated at $175 an hour and needs your approval before we start.',
  },
  {
    n: '07',
    time: '30 days',
    title: 'Explore and share',
    text: 'The prototype stays online for 30 days with a shareable link for colleagues, leadership or investors. Source code is available on request.',
  },
  {
    n: '08',
    time: 'Optional',
    title: 'Keep building, if it earns it',
    text: 'If the idea deserves more, a partnership gives you a standing pool of hours. If not, you stop at one Sprint with a clear answer.',
  },
];

export const statuses = [
  { name: 'Submitted', text: 'Your idea has arrived and is in the queue for review.' },
  { name: 'Under review', text: 'We are reading it and preparing questions or a scope.' },
  { name: 'Awaiting scope approval', text: 'Written requirements are ready for you to approve.' },
  { name: 'Approved', text: 'You have signed off and the work is authorized.' },
  { name: 'Queued', text: 'Scheduled and waiting for an engineer to start.' },
  { name: 'In development', text: 'Being built; progress notes appear here.' },
  { name: 'Ready for review', text: 'A link is available for you to try the prototype.' },
  { name: 'Revision requested', text: 'Your feedback is being worked into the prototype.' },
  { name: 'Completed', text: 'Delivered, hosted and shareable for 30 days.' },
  { name: 'Archived', text: 'Closed out; the record and source stay available to you.' },
];

export const processNotes = [
  {
    title: 'Estimated versus actual',
    text: 'Every request tracks estimated hours and actual hours separately, so you can see where time went.',
  },
  {
    title: 'Changes get their own estimate',
    text: 'Anything beyond the approved plan is written up as a change with its own estimate for you to approve or decline.',
  },
  {
    title: 'Hosting and ownership',
    text: 'A delivered prototype stays online for 30 days. Once paid for, the source code belongs to you.',
  },
];
