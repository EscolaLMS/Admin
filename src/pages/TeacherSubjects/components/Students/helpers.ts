import type { DefaultOptionType } from 'antd/lib/select';

import { hasClassRegister } from '../ClassRegister/helpers';
import type { StudentsFilters, TableDataProps } from './types';

export const getGroupsOptions = (subjectGroups: API.SubjectGroups[]): DefaultOptionType[] =>
  subjectGroups.map(({ id, name }) => ({
    label: name,
    value: id,
  }));

export const getTableData = (
  studentUserGroups: API.StudentUserGroup[],
  finalGrades: API.FinalGradeItem[],
): TableDataProps[] =>
  studentUserGroups.reduce<TableDataProps[]>((acc, curr) => {
    if (!curr?.users) return acc;

    // A fact about the Subject Group, so work it out once for all its Student Records.
    const groupHasClassRegister = hasClassRegister(curr.id, finalGrades);
    const userTable = curr.users.reduce<TableDataProps[]>((innerAcc, currentUser) => {
      const studentInFinalGrades = finalGrades.some((grade) => grade.user.id === currentUser.id);

      return currentUser.academic_teacher_id !== null && !studentInFinalGrades
        ? innerAcc
        : [
            ...innerAcc,
            {
              group_id: curr.id,
              group_name: curr.name,
              user_id: currentUser.id,
              first_name: currentUser.first_name,
              last_name: currentUser.last_name,
              email: currentUser.email,
              has_class_register: groupHasClassRegister,
            },
          ];
    }, []);

    return [...acc, ...userTable];
  }, []);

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
