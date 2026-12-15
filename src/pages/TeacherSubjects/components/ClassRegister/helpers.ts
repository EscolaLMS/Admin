import { format } from 'date-fns';

import { DATETIME_FORMAT } from '../../../../consts/dates';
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

// A Subject Group can have two Class Sessions on one day, so the time tells their columns apart.
export const formatSessionColumnTitle = (dateFrom: Date | string): string =>
  format(new Date(dateFrom), DATETIME_FORMAT);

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

export const GROUP_ID_PARAM = 'group_id';

export const parseGroupId = (search: string, groupIds: number[]): number | undefined => {
  const raw = new URLSearchParams(search).get(GROUP_ID_PARAM);
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return groupIds.includes(parsed) ? parsed : undefined;
};

export const resolveGroupId = (search: string, groupIds: number[]): number | undefined =>
  parseGroupId(search, groupIds) ?? groupIds[0];

export const buildGroupSearch = (currentSearch: string, groupId: number): string => {
  const params = new URLSearchParams(currentSearch);
  params.set(GROUP_ID_PARAM, String(groupId));
  return params.toString();
};

export const classRegisterPath = (semesterSubjectId: number, groupId: number): string =>
  `/teacher/subjects/${semesterSubjectId}/class-register?${GROUP_ID_PARAM}=${groupId}`;

// The register takes the tutor and grade scale from final-grade rows,
// so a Subject Group without them has no Class Register.
export const hasClassRegister = (groupId: number, finalGrades: API.FinalGradeItem[]): boolean =>
  finalGrades.some((finalGrade) => finalGrade.group_id === groupId);
