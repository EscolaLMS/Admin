import type { StudentsFilters } from './types';

const STUDENTS_TEXT_FILTERS = ['first_name', 'last_name', 'email'] as const;
const STUDENTS_GROUPS_PARAM = 'groups';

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
