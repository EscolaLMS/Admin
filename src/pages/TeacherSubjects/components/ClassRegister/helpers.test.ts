import { describe, expect, it } from '@jest/globals';

import { AttendanceValue, ExamGradeType } from '../../../../services/escola-lms/enums';
import {
  buildGroupSearch,
  classRegisterPath,
  dropUserIdSearch,
  examTitleMessageId,
  getRowPage,
  getScheduleAttendanceHeaderState,
  isFrozenAttendance,
  isGroupStudent,
  isPercentExam,
  parseGroupId,
  parseUserId,
  resolveGroupId,
} from './helpers';

const finalGrade = (userId: number) => ({ user: { id: userId } } as API.FinalGradeItem);

describe('isGroupStudent', () => {
  it('includes a student with no academic teacher regardless of final grades', () => {
    expect(isGroupStudent(null, 1, [])).toBe(true);
  });

  it('includes a student with an academic teacher when present in final grades', () => {
    expect(isGroupStudent(99, 1, [finalGrade(1)])).toBe(true);
  });

  it('excludes a student with an academic teacher who is absent from final grades', () => {
    expect(isGroupStudent(99, 1, [finalGrade(2)])).toBe(false);
  });
});

describe('isFrozenAttendance', () => {
  it('freezes excused-absence and present-not-exercising', () => {
    expect(isFrozenAttendance(AttendanceValue.EXCUSED_ABSENCE)).toBe(true);
    expect(isFrozenAttendance(AttendanceValue.PRESENT_NOT_EXERCISING)).toBe(true);
  });

  it('does not freeze present, absent or null', () => {
    expect(isFrozenAttendance(AttendanceValue.PRESENT)).toBe(false);
    expect(isFrozenAttendance(AttendanceValue.ABSENT)).toBe(false);
    expect(isFrozenAttendance(null)).toBe(false);
  });
});

describe('getScheduleAttendanceHeaderState', () => {
  const SCHEDULE = 10;
  const state = (values: Record<number, API.AttendanceValue>, ids: number[]) =>
    getScheduleAttendanceHeaderState({ [SCHEDULE]: values }, SCHEDULE, ids);

  it('is "all present" only when every non-excused student is PRESENT', () => {
    expect(state({ 1: AttendanceValue.PRESENT, 2: AttendanceValue.PRESENT }, [1, 2])).toEqual({
      allPresent: true,
      allEmpty: false,
    });
  });

  it('excludes frozen statuses (excused, not-exercising) from the calc (still "all present")', () => {
    expect(
      state({ 1: AttendanceValue.PRESENT, 2: AttendanceValue.EXCUSED_ABSENCE }, [1, 2]),
    ).toEqual({ allPresent: true, allEmpty: false });
    expect(
      state({ 1: AttendanceValue.PRESENT, 2: AttendanceValue.PRESENT_NOT_EXERCISING }, [1, 2]),
    ).toEqual({ allPresent: true, allEmpty: false });
  });

  it('treats absent and null as empty (not present)', () => {
    expect(state({ 1: AttendanceValue.ABSENT }, [1])).toEqual({
      allPresent: false,
      allEmpty: true,
    });
    expect(state({}, [1])).toEqual({ allPresent: false, allEmpty: true });
  });

  it('is empty (not present) when the whole group is frozen', () => {
    expect(state({ 1: AttendanceValue.PRESENT_NOT_EXERCISING }, [1])).toEqual({
      allPresent: false,
      allEmpty: true,
    });
  });

  it('is indeterminate (neither all-present nor all-empty) on a mixed schedule', () => {
    expect(state({ 1: AttendanceValue.PRESENT, 2: AttendanceValue.ABSENT }, [1, 2])).toEqual({
      allPresent: false,
      allEmpty: false,
    });
  });

  it('is empty (not present) when the whole group is excused', () => {
    expect(state({ 1: AttendanceValue.EXCUSED_ABSENCE }, [1])).toEqual({
      allPresent: false,
      allEmpty: true,
    });
  });

  it('is empty when the group roster is empty', () => {
    expect(state({}, [])).toEqual({ allPresent: false, allEmpty: true });
  });
});

describe('isPercentExam', () => {
  it('treats the manual-grade and pass/fail types as non-percent', () => {
    expect(isPercentExam(ExamGradeType.ManualGrades)).toBe(false);
    expect(isPercentExam(ExamGradeType.ManualPass)).toBe(false);
  });

  it('treats every other type as a 0-100 percentage', () => {
    expect(isPercentExam(ExamGradeType.Manual)).toBe(true);
    expect(isPercentExam(ExamGradeType.TeamsForms)).toBe(true);
    expect(isPercentExam(ExamGradeType.TeamsLecture)).toBe(true);
    expect(isPercentExam(ExamGradeType.TestPortal)).toBe(true);
  });

  it('treats the generated quiz/project types as percent, so their grade renders read-only', () => {
    expect(isPercentExam(ExamGradeType.Quiz)).toBe(true);
    expect(isPercentExam(ExamGradeType.Project)).toBe(true);
  });

  it('defaults an unknown type to percent, matching ExamGradeInput’s default branch', () => {
    expect(isPercentExam('some_new_backend_type' as ExamGradeType)).toBe(true);
  });
});

describe('examTitleMessageId (AW-44)', () => {
  it('shows the weight for any exam that carries one', () => {
    expect(examTitleMessageId(1)).toBe('examTitleWithWeight');
    expect(examTitleMessageId(50)).toBe('examTitleWithWeight');
    expect(examTitleMessageId(100)).toBe('examTitleWithWeight');
  });

  it('omits the weight when the exam has none (manual-grade / pass-fail come back null)', () => {
    expect(examTitleMessageId(null)).toBe('examTitleWithoutWeight');
    expect(examTitleMessageId(undefined)).toBe('examTitleWithoutWeight');
  });

  it('omits the weight for 0, which the weighted average also skips', () => {
    expect(examTitleMessageId(0)).toBe('examTitleWithoutWeight');
  });
});

describe('parseGroupId', () => {
  const groupIds = [10, 20, 30];

  it('reads a group id that belongs to the Semester Subject', () => {
    expect(parseGroupId('?group_id=20', groupIds)).toBe(20);
  });

  it('returns undefined when the param is absent, non-numeric or not a subject group', () => {
    expect(parseGroupId('', groupIds)).toBeUndefined();
    expect(parseGroupId('?group_id=abc', groupIds)).toBeUndefined();
    expect(parseGroupId('?group_id=99', groupIds)).toBeUndefined();
  });
});

describe('resolveGroupId', () => {
  const groupIds = [10, 20, 30];

  it('uses the group from the URL when it belongs to the Semester Subject', () => {
    expect(resolveGroupId('?group_id=30', groupIds)).toBe(30);
  });

  it('falls back to the first group when the URL group is absent, invalid or unknown', () => {
    expect(resolveGroupId('', groupIds)).toBe(10);
    expect(resolveGroupId('?group_id=abc', groupIds)).toBe(10);
    expect(resolveGroupId('?group_id=99', groupIds)).toBe(10);
  });

  it('returns undefined when the Semester Subject has no groups', () => {
    expect(resolveGroupId('?group_id=10', [])).toBeUndefined();
  });
});

describe('buildGroupSearch', () => {
  it('sets the group id', () => {
    expect(buildGroupSearch('', 10)).toBe('group_id=10');
  });

  it('overwrites an existing group id and keeps unrelated params', () => {
    expect(buildGroupSearch('?page=2&group_id=10', 20)).toBe('page=2&group_id=20');
  });
});

describe('classRegisterPath', () => {
  it('links to the Class Register of the given Subject Group', () => {
    expect(classRegisterPath(2155, 42)).toBe('/teacher/subjects/2155/class-register?group_id=42');
  });

  it('names the Student Record to scroll to when a student is given', () => {
    expect(classRegisterPath(2155, 42, 7)).toBe(
      '/teacher/subjects/2155/class-register?group_id=42&user_id=7',
    );
  });
});

describe('parseUserId', () => {
  it('reads the Student Record to scroll to from the query string', () => {
    expect(parseUserId('?group_id=10&user_id=7')).toBe(7);
  });

  it('returns undefined when the param is absent or non-numeric', () => {
    expect(parseUserId('?group_id=10')).toBeUndefined();
    expect(parseUserId('?user_id=abc')).toBeUndefined();
  });
});

describe('getRowPage', () => {
  // 5 Student Records sorted as the register shows them, 2 per page: [1,2] [3,4] [5]
  const rowIds = [11, 12, 13, 14, 15];

  it('returns the 1-based page the Student Record is on', () => {
    expect(getRowPage(rowIds, 11, 2)).toBe(1);
    expect(getRowPage(rowIds, 12, 2)).toBe(1);
    expect(getRowPage(rowIds, 13, 2)).toBe(2);
    expect(getRowPage(rowIds, 15, 2)).toBe(3);
  });

  it('returns undefined when the Student Record is not in the register', () => {
    expect(getRowPage(rowIds, 99, 2)).toBeUndefined();
  });
});

describe('dropUserIdSearch', () => {
  it('removes the Student Record to scroll to and keeps the other params', () => {
    expect(dropUserIdSearch('?group_id=10&user_id=7&page=2')).toBe('group_id=10&page=2');
  });

  it('leaves a query string without a Student Record unchanged', () => {
    expect(dropUserIdSearch('?group_id=10')).toBe('group_id=10');
  });
});
