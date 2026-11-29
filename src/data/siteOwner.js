// Who runs CAIO Forum: shown on the About page (/about), linked from the footer,
// the home sidebar and the owner's member page, and used in structured data so
// search engines can connect the site to a real person.
export const SITE_OWNER = {
  name: 'Haman Sharma',
  jobTitle: 'Solution Architect',
  linkedIn: 'https://www.linkedin.com/in/haman-sharma-a2592822/',
  // Their forum usernames, so their member page can link to the About page.
  memberNames: ['Haman Sharma', 'hamansharma'],
  bio: [
    'I’m a Solution Architect with 20+ years building and modernizing business-critical systems in regulated financial services and insurance, from mainframe to cloud.',
    'I started CAIO Forum while completing the Chief AI Officer program at the University of Chicago Booth School of Business, to share practical, responsible ways to put AI to work.',
  ],
  highlights: [
    '20+ years across financial services and insurance',
    'Expertise in modernization and AI enablement',
    'AI-enabled workflows in production, with governance and human review built in',
  ],
  offers: [
    { id: 'pro-bono', title: 'Pro-bono advice', text: 'A free 30-minute call for nonprofits, students and early-stage founders working out where AI fits.' },
    { id: 'advisory', title: 'Advisory', text: 'AI strategy and roadmaps, AI governance, build vs. buy decisions, and modernization in regulated industries.' },
    { id: 'board', title: 'Board roles', text: 'Open to board and advisory board seats, contributing across strategy, technology, risk and governance, including AI, especially in financial services and insurance.' },
    { id: 'speaking', title: 'Speaking', text: 'Talks, panels, podcasts and workshops on AI leadership and responsible adoption.' },
  ],
};

// Topics offered in the contact form.
export const CONTACT_TOPICS = [
  { id: 'pro-bono', label: 'Pro-bono advice' },
  { id: 'advisory', label: 'Advisory' },
  { id: 'board', label: 'Board roles' },
  { id: 'speaking', label: 'Speaking' },
  { id: 'other', label: 'Something else' },
];

export const isSiteOwner = name => SITE_OWNER.memberNames.some(member => member.toLowerCase() === String(name || '').trim().toLowerCase());
