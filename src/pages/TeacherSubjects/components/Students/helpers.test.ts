import { describe, expect, it } from '@jest/globals';

import {
  buildStudentsSearch,
  getGroupsOptions,
  getTableData,
  parseStudentsFilters,
} from './helpers';

const student = (id: number, academicTeacherId: number | null = null) =>
  ({
    id,
    first_name: `First${id}`,
    last_name: `Last${id}`,
    email: `s${id}@x.pl`,
    academic_teacher_id: academicTeacherId,
  } as API.StudentUser);

const subjectGroup = (id: number, users: API.StudentUser[]) =>
  ({ id, name: `Group ${id}`, users } as API.StudentUserGroup);

const finalGrade = (userId: number, groupId: number) =>
  ({ user: { id: userId }, group_id: groupId } as API.FinalGradeItem);

describe('getGroupsOptions', () => {
  it('offers each Subject Group by name', () => {
    expect(
      getGroupsOptions([
        { id: 10, name: 'Group A' },
        { id: 20, name: 'Group B' },
      ] as API.SubjectGroups[]),
    ).toEqual([
      { label: 'Group A', value: 10 },
      { label: 'Group B', value: 20 },
    ]);
  });
});

describe('getTableData', () => {
  it('lists one Student Record per student and Subject Group', () => {
    expect(getTableData([subjectGroup(10, [student(1)])], [])).toEqual([
      {
        group_id: 10,
        group_name: 'Group 10',
        user_id: 1,
        first_name: 'First1',
        last_name: 'Last1',
        email: 's1@x.pl',
        has_class_register: false,
      },
    ]);
  });

  it('gives a student in two Subject Groups two Student Records', () => {
    const rows = getTableData([subjectGroup(10, [student(1)]), subjectGroup(20, [student(1)])], []);
    expect(rows.map(({ group_id, user_id }) => [group_id, user_id])).toEqual([
      [10, 1],
      [20, 1],
    ]);
  });

  it('keeps a student with an academic teacher only when they have final grades', () => {
    const rows = getTableData(
      [subjectGroup(10, [student(1, 99), student(2, 99), student(3)])],
      [finalGrade(1, 10)],
    );
    expect(rows.map(({ user_id }) => user_id)).toEqual([1, 3]);
  });

  it('marks the Student Records of a Subject Group with final grades as having a Class Register', () => {
    const rows = getTableData(
      [subjectGroup(10, [student(1)]), subjectGroup(20, [student(2)])],
      [finalGrade(1, 10)],
    );
    expect(rows.map(({ group_id, has_class_register }) => [group_id, has_class_register])).toEqual([
      [10, true],
      [20, false],
    ]);
  });

  it('skips a Subject Group with no users', () => {
    expect(getTableData([{ id: 10, name: 'Group 10' } as API.StudentUserGroup], [])).toEqual([]);
  });
});

describe('parseStudentsFilters', () => {
  const groupIds = [10, 20, 30];

  it('reads the Students tab search from the query string', () => {
    expect(
      parseStudentsFilters(
        '?groups=10&groups=30&first_name=Anna&last_name=Nowak&email=an%40x.pl',
        groupIds,
      ),
    ).toEqual({ groups: [10, 30], first_name: 'Anna', last_name: 'Nowak', email: 'an@x.pl' });
  });

  it('returns no filters for an empty query string', () => {
    expect(parseStudentsFilters('', groupIds)).toEqual({});
  });

  it('keeps only groups that belong to the Semester Subject', () => {
    expect(parseStudentsFilters('?groups=10&groups=99&groups=abc', groupIds)).toEqual({
      groups: [10],
    });
    expect(parseStudentsFilters('?groups=99', groupIds)).toEqual({});
  });

  it('ignores empty text params', () => {
    expect(parseStudentsFilters('?first_name=&email=', groupIds)).toEqual({});
  });
});

describe('buildStudentsSearch', () => {
  it('writes the applied filters, one param per group', () => {
    expect(
      buildStudentsSearch('', { groups: [10, 30], first_name: 'Anna', email: 'an@x.pl' }),
    ).toBe('groups=10&groups=30&first_name=Anna&email=an%40x.pl');
  });

  it('removes filters that were cleared and keeps unrelated params', () => {
    expect(
      buildStudentsSearch('?page=2&groups=10&first_name=Anna&last_name=Nowak', {
        last_name: 'Kowal',
      }),
    ).toBe('page=2&last_name=Kowal');
    expect(buildStudentsSearch('?groups=10&first_name=Anna', {})).toBe('');
  });

  it('round-trips with parseStudentsFilters', () => {
    const filters = { groups: [20], last_name: 'Nowak' };
    expect(parseStudentsFilters(buildStudentsSearch('', filters), [10, 20])).toEqual(filters);
  });
});
