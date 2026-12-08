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

// Link to the Class Register of a Student Record's Subject Group.
export const classRegisterPath = (semesterSubjectId: number, groupId: number): string =>
  `/teacher/subjects/${semesterSubjectId}/class-register?${GROUP_ID_PARAM}=${groupId}`;

// A Subject Group has a Class Register only when it has final-grade rows: the
// register takes the tutor and grade scale from them. Groups without grades
// (e.g. consultations) have none.
export const hasClassRegister = (groupId: number, finalGrades: API.FinalGradeItem[]): boolean =>
  finalGrades.some((finalGrade) => finalGrade.group_id === groupId);
