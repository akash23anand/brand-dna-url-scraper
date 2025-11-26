const NAME_FRAGMENT = '[A-Z][a-z]+(?:\\s+[A-Z][a-z]+){1,3}';
const ACTION_WORDS = [
  'founded',
  'established',
  'created',
  'started',
  'launched',
  'built',
  'crafted',
  'developed',
  'designed',
  'formed',
  'run',
  'led',
  'headed',
  'helmed',
  'owned'
];

const NON_PERSON_TOKENS = new Set([
  'American',
  'America',
  'West',
  'East',
  'North',
  'South',
  'Pacific',
  'Atlantic',
  'States',
  'State',
  'United',
  'Europe',
  'European',
  'Asia',
  'Asian',
  'Africa',
  'African',
  'Australia',
  'Australian',
  'Canada',
  'Canadian',
  'Mexico',
  'Mexican',
  'New',
  'York',
  'Los',
  'Angeles',
  'San',
  'Francisco',
  'Chicago',
  'London',
  'Paris',
  'Tokyo',
  'Berlin',
  'Sydney',
  'Toronto',
  'Vancouver',
  'Pendleton',
  'Company',
  'Brand',
  'Brands',
  'Studio',
  'Studios',
  'Collective',
  'Group',
  'Goods',
  'Design',
  'Designs',
  'Supply',
  'Co',
  'Co.',
  'Maison',
  'Atelier',
  'Ateliers',
  'Cafe',
  'Coffee',
  'Roasters',
  'Brew',
  'Brewery',
  'Kitchen',
  'Bakery',
  'House',
  'Homes',
  'Home',
  'Outfitters',
  'Trading',
  'Works',
  'Workshop',
  'Labs',
  'Lab',
  'Society',
  'Club',
  'Market',
  'Markets',
  'Store',
  'Stores',
  'Shop',
  'Shops',
  'Inc',
  'LLC',
  'Ltd',
  'Holdings',
  'Enterprises',
  'Industries',
  'Textiles',
  'Garments'
]);

const ROLE_TERMS = [
  'founder',
  'founders',
  'co-founder',
  'co-founders',
  'cofounder',
  'cofounders',
  'chief executive officer',
  'chief creative officer',
  'chief design officer',
  'chief marketing officer',
  'ceo',
  'cto',
  'cfo',
  'creative director',
  'art director',
  'lead designer',
  'head of design',
  'master distiller',
  'master brewer',
  'executive chef',
  'chef',
  'mixologist',
  'sommelier',
  'brand ambassador',
  'spokesperson',
  'artisan',
  'craftsman',
  'craftswoman',
  'designer',
  'photographer',
  'artist',
  'illustrator',
  'model'
];

const ACTION_WITH_BY_REGEX = new RegExp(
  `\\b(${ACTION_WORDS.join('|')})([^.!?]{0,80}?)(\\bby\\s+(?:[A-Za-z]+\\s+){0,4}(${NAME_FRAGMENT}))`,
  'gi'
);

const ROLE_WITH_NAME_REGEX = new RegExp(
  `\\b(?:${ROLE_TERMS.map(toRolePattern).join('|')})\\s+(${NAME_FRAGMENT})`,
  'gi'
);

const NAMED_AFTER_REGEX = new RegExp(`\\bnamed\\s+(?:after|for)\\s+(${NAME_FRAGMENT})`, 'gi');

function toRolePattern(term: string): string {
  return term
    .replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
    .replace(/\s+/g, '\\s+');
}

function looksLikePerson(name: string): boolean {
  if (!name) return false;
  const words = name.trim().split(/\s+/);
  if (words.length < 2) {
    return false;
  }
  return words.every((word) => !NON_PERSON_TOKENS.has(word));
}

function formatRoleReplacement(role: string): string {
  const normalized = role.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized.includes('co-founder') || normalized.includes('cofounder')) {
    return 'co-founders';
  }
  if (normalized.includes('founder')) {
    return 'founders';
  }
  if (normalized === 'ceo' || normalized === 'cto' || normalized === 'cfo') {
    return normalized.toUpperCase();
  }
  return `the ${normalized}`;
}

function replaceActionClause(match: string, verb: string, middle: string, _clause: string, name: string): string {
  if (!looksLikePerson(name)) {
    return match;
  }
  const spacing = middle.endsWith(' ') ? middle : `${middle} `;
  return `${verb}${spacing.trimEnd()} by our founding team`;
}

function replaceRoleClause(match: string, name: string, _offset: number, _source: string): string {
  const nameIndex = match.indexOf(name);
  const matchedRole = nameIndex >= 0 ? match.slice(0, nameIndex).trim() : match.trim();
  if (!looksLikePerson(name)) {
    return match;
  }
  return formatRoleReplacement(matchedRole);
}

function replaceNamedAfter(match: string, name: string): string {
  if (!looksLikePerson(name)) {
    return match;
  }
  return 'named after its founding heritage';
}

export function sanitizeRealPersonReferences(input?: string | null): string {
  if (!input) {
    return '';
  }
  let sanitized = input;

  sanitized = sanitized.replace(ACTION_WITH_BY_REGEX, replaceActionClause);
  sanitized = sanitized.replace(ROLE_WITH_NAME_REGEX, replaceRoleClause);
  sanitized = sanitized.replace(NAMED_AFTER_REGEX, replaceNamedAfter);

  return sanitized
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .trim();
}
