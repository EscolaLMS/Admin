import type { DefaultOptionType } from 'antd/lib/select';

import { hasClassRegister, isGroupStudent } from '../ClassRegister/helpers';
import type { StudentRecordRow, StudentsFilters } from './types';

export const getGroupsOptions = (subjectGroups: API.SubjectGroups[]): DefaultOptionType[] =>
  subjectGroups.map(({ id, name }) => ({
    label: name,
    value: id,
  }));

export const getTableData = (
  subjectGroups: API.StudentUserGroup[],
  finalGrades: API.FinalGradeItem[],
): StudentRecordRow[] =>
  subjectGroups.flatMap((subjectGroup) => {
    if (!subjectGroup?.users) return [];

    // A fact about the Subject Group, so work it out once for all its Student Records.
    const groupHasClassRegister = hasClassRegister(subjectGroup.id, finalGrades);

    return subjectGroup.users
      .filter((student) => isGroupStudent(student.academic_teacher_id, student.id, finalGrades))
      .map((student) => ({
        group_id: subjectGroup.id,
        group_name: subjectGroup.name,
        user_id: student.id,
        first_name: student.first_name,
        last_name: student.last_name,
        email: student.email,
        has_class_register: groupHasClassRegister,
      }));
  });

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
