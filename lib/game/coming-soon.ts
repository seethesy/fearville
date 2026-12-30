// Harboured Secrets, a script that is on its way: what the Rules page names of
// it. It is shown and nothing else, so it stays out of SCRIPTS, the role lists
// and CURSES (./types.ts), and nothing can deal, place or search it.
export const COMING_SOON = 'Coming soon';

export const HARBOURED_SECRETS = {
  id: 'harbouredSecrets',
  name: 'Harboured Secrets',
  teams: [
    {
      name: 'Villagers',
      tone: 'good',
      roles: [
        { id: 'mermaid', name: 'Mermaid' },
        { id: 'marine', name: 'Marine' },
        { id: 'diver', name: 'Deepsea Diver' },
        { id: 'captain', name: 'Captain' },
        { id: 'firstmate', name: 'First Mate' },
        { id: 'engineer', name: 'Engineer' },
        { id: 'surfer', name: 'Surfer' },
        { id: 'harbormaster', name: 'Harbormaster' },
        { id: 'fisherman', name: 'Fisherman' },
      ],
    },
    {
      name: 'Travelers',
      tone: 'traveler',
      roles: [
        { id: 'nessy', name: 'Nessy' },
        { id: 'fluffy', name: 'Fluffy' },
      ],
    },
    {
      name: 'Haunts',
      tone: 'evil',
      roles: [
        { id: 'siren', name: 'Siren' },
        { id: 'bakunawa', name: 'Bakunawa' },
        { id: 'corsair', name: 'Corsair' },
        { id: 'squid', name: 'Colossal Squid' },
      ],
    },
    {
      name: 'Horrors',
      tone: 'evil',
      roles: [
        { id: 'blackbeard', name: 'Blackbeard' },
        { id: 'scylla', name: 'Scylla' },
        { id: 'kraken', name: 'Kraken' },
      ],
    },
  ],
  /** A curse every script will have. */
  curse: { id: 'lost', name: 'Lost', hidden: true },
} as const;
