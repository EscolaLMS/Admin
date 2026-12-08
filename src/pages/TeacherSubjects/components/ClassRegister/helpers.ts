import { AttendanceValue, ExamGradeType } from '../../../../services/escola-lms/enums';

export const isGroupStudent = (
  academicTeacherId: number | null,
  studentId: number,
  finalGrades: API.FinalGradeItem[],
): boolean =>
  academicTeacherId === null || finalGrades.some((teacher) => teacher.user.id === studentId);

const NON_PERCENT_EXAM_TYPES: readonly ExamGradeType[] = [
  ExamGradeType.ManualPass,
  ExamGradeType.ManualGrades,
];

export const isPercentExam = (type: ExamGradeType): boolean =>
  !NON_PERCENT_EXAM_TYPES.includes(type);

export const examTitleMessageId = (weight: number | null | undefined): string =>
  weight ? 'examTitleWithWeight' : 'examTitleWithoutWeight';

const FROZEN_STATUSES: readonly API.AttendanceValue[] = [
  AttendanceValue.EXCUSED_ABSENCE,
  AttendanceValue.PRESENT_NOT_EXERCISING,
];

export const isFrozenAttendance = (value: API.AttendanceValue | null): boolean =>
  value !== null && FROZEN_STATUSES.includes(value);

export const getScheduleAttendanceHeaderState = (
  attendanceBySchedule: Record<number, Record<number, API.AttendanceValue>>,
  scheduleId: number,
  groupStudentIds: number[],
): { allPresent: boolean; allEmpty: boolean } => {
  const valueOf = (id: number) => attendanceBySchedule[scheduleId]?.[id] ?? null;
  const relevantIds = groupStudentIds.filter((id) => !isFrozenAttendance(valueOf(id)));
  const presentCount = relevantIds.filter((id) => valueOf(id) === AttendanceValue.PRESENT).length;
  const allPresent = relevantIds.length > 0 && presentCount === relevantIds.length;
  const allEmpty = presentCount === 0;

  return { allPresent, allEmpty };
};

// URL <-> selected Subject Group mapping for the Class Register. Side-effect free
// (no umi `history`) so it's unit-testable; the component does the navigation.
export const GROUP_ID_PARAM = 'group_id';

// The group id from the query string, but only when it is one of `groupIds`
// (the Semester Subject's groups); otherwise undefined.
export const parseGroupId = (search: string, groupIds: number[]): number | undefined => {
  const raw = new URLSearchParams(search).get(GROUP_ID_PARAM);
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return groupIds.includes(parsed) ? parsed : undefined;
};

export const USER_ID_PARAM = 'user_id';

// The Student Record (by student id) the Class Register should scroll to, if any.
export const parseUserId = (search: string): number | undefined => {
  const raw = new URLSearchParams(search).get(USER_ID_PARAM);
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? undefined : parsed;
};

// The group the Class Register should show: the one from the URL when valid,
// otherwise the first group (undefined when the Semester Subject has no groups).
export const resolveGroupId = (search: string, groupIds: number[]): number | undefined =>
  parseGroupId(search, groupIds) ?? groupIds[0];

// Next query string (without leading `?`) with `group_id` set; other params kept.
export const buildGroupSearch = (currentSearch: string, groupId: number): string => {
  const params = new URLSearchParams(currentSearch);
  params.set(GROUP_ID_PARAM, String(groupId));
  return params.toString();
};

// Next query string (without leading `?`) with the student to scroll to removed.
export const dropUserIdSearch = (currentSearch: string): string => {
  const params = new URLSearchParams(currentSearch);
  params.delete(USER_ID_PARAM);
  return params.toString();
};

// Link to the Class Register of a Student Record's Subject Group; with `userId`
// the register also scrolls to that student's row.
export const classRegisterPath = (
  semesterSubjectId: number,
  groupId: number,
  userId?: number,
): string => {
  const params = new URLSearchParams({ [GROUP_ID_PARAM]: String(groupId) });
  if (userId !== undefined) {
    params.set(USER_ID_PARAM, String(userId));
  }
  return `/teacher/subjects/${semesterSubjectId}/class-register?${params.toString()}`;
};

// 1-based table page holding the row `id`, given the rows in display order;
// undefined when the row isn't there.
export const getRowPage = (rowIds: number[], id: number, pageSize: number): number | undefined => {
  const index = rowIds.indexOf(id);
  return index === -1 ? undefined : Math.floor(index / pageSize) + 1;
};
