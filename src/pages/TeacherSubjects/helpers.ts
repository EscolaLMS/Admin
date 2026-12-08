// URL <-> filter mappings for the Teacher Subjects pages. Side-effect free
// (no umi `history`) so it's unit-testable in isolation — see helpers.test.ts.
// The component performs the actual history.replace with the string these produce.
export const SEMESTER_ID_PARAM = 'semester_id';

// Returns a number (so it matches the numeric <Select.Option> values)
// or undefined when absent or not a valid number, in which case no semester filter is applied.
export const parseSemesterId = (search: string): number | undefined => {
  const raw = new URLSearchParams(search).get(SEMESTER_ID_PARAM);
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? undefined : parsed;
};

// Builds the next location search string with the semester filter applied: sets
// the param when a semester is selected, removes it when cleared. Other existing
// params in `currentSearch` are preserved. Returns the query string without a
// leading `?`.
export const buildSemesterSearch = (currentSearch: string, semesterId?: number): string => {
  const params = new URLSearchParams(currentSearch);
  if (semesterId) {
    params.set(SEMESTER_ID_PARAM, String(semesterId));
  } else {
    params.delete(SEMESTER_ID_PARAM);
  }
  return params.toString();
};

// Search filters of a Semester Subject's Students tab, as kept in the URL so the
// search survives a refresh or leaving the subject and coming back.
export type StudentsFilters = {
  groups?: number[];
  first_name?: string;
  last_name?: string;
  email?: string;
};

const STUDENTS_TEXT_FILTERS = ['first_name', 'last_name', 'email'] as const;
const STUDENTS_GROUPS_PARAM = 'groups';

// Reads the Students tab filters from the query string. Groups are kept only
// when they belong to the Semester Subject (`groupIds`); empty values are dropped.
export const parseStudentsFilters = (search: string, groupIds: number[]): StudentsFilters => {
  const params = new URLSearchParams(search);
  const filters: StudentsFilters = {};

  const groups = params
    .getAll(STUDENTS_GROUPS_PARAM)
    .map(Number)
    .filter((id) => groupIds.includes(id));
  if (groups.length) {
    filters.groups = groups;
  }

  STUDENTS_TEXT_FILTERS.forEach((key) => {
    const value = params.get(key);
    if (value) {
      filters[key] = value;
    }
  });

  return filters;
};

// Next query string (without leading `?`) holding exactly the given Students tab
// filters: set ones are written (one `groups` param per group), cleared ones
// removed. Other params in `currentSearch` are preserved.
export const buildStudentsSearch = (currentSearch: string, filters: StudentsFilters): string => {
  const params = new URLSearchParams(currentSearch);

  params.delete(STUDENTS_GROUPS_PARAM);
  (filters.groups ?? []).forEach((id) => params.append(STUDENTS_GROUPS_PARAM, String(id)));

  STUDENTS_TEXT_FILTERS.forEach((key) => {
    const value = filters[key];
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
  });

  return params.toString();
};
