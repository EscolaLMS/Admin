import type { ProFormInstance } from '@ant-design/pro-form';
import type { ActionType, ProColumns } from '@ant-design/pro-table';
import { Button, Modal, Spin, Table, Tooltip, message } from 'antd';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, history, useIntl, useLocation, useParams } from 'umi';

import AutoSearchProTable from '@/components/AutoSearchProTable';
import BookmarkNoteModal from '@/components/BookmarkNoteModal';
import PERMISSIONS from '@/consts/permissions';
import { usePermissions } from '@/hooks/usePermissions';
import {
  bulkChangeAttendance,
  groupAttendanceSchedule as fetchGroupAttendanceSchedule,
  removeAttendanceColumn,
} from '@/services/escola-lms/attendances';
import { AttendanceValue } from '@/services/escola-lms/enums';
import { getExams as fetchExams } from '@/services/escola-lms/exams';
import {
  getGradeTerms as fetchGradeTerms,
  getGroupFinalGrades as fetchGroupFinalGrades,
  getSubjectGradeScales as fetchSubjectGradeScales,
  getSubjectTutorGrades as fetchSubjectTutorGrades,
} from '@/services/escola-lms/grades';
import { studentUserGroup as fetchStudentUserGroup } from '@/services/escola-lms/student_user_groups';
import { EditOutlined } from '@ant-design/icons';
import { useTeacherSubject } from '../../context';
import {
  getProposedGrade,
  getScalesBySubjectScaleFormId,
  getStudentExamsFromExams,
  getWeightedAverage,
} from '../FinalGradesDetails/utils';
import { TEACHER_SUBJECTS_PAGE_SIZE } from '../consts';
import {
  buildGroupSearch,
  hasClassRegister,
  isFrozenAttendance,
  parseGroupId,
  resolveGroupId,
} from './helpers';
import type { ClassRegisterTableItem } from './types';
import {
  getAttendanceCols,
  getAttendanceSummaryCells,
  getExamsCols,
  getFinalGrades,
  getFinalGradesCols,
  getStudentAttendances,
  getStudentExamResults,
  getStudentFinalGrades,
  isGroupStudent,
} from './utils';

export const ClassRegister: React.FC = () => {
  const { teacherSubjectData, semester_subject_id } = useTeacherSubject();
  const location = useLocation();
  const { tab } = useParams<{ tab?: string }>();
  const groupOptions = useMemo(
    () => (teacherSubjectData?.groups ?? []).map(({ id, name }) => ({ value: id, label: name })),
    [teacherSubjectData?.groups],
  );
  const groupIds = useMemo(() => groupOptions.map(({ value }) => value), [groupOptions]);
  // Group whose data the table shows (before the first load: the one it is
  // loading). The tab mounts lazily on first visit, so the URL at mount time is
  // the one that opened it (e.g. the link from a Student Record).
  const [selectedGroupId, setSelectedGroupId] = useState(() =>
    resolveGroupId(location.search, groupIds),
  );
  // Snapshot for the search form's initial value, which must stay fixed after mount.
  const initialGroupId = useRef(selectedGroupId).current;
  const selectedGroupName = groupOptions.find(({ value }) => value === selectedGroupId)?.label;
  const [dynamicCols, setDynamicCols] = useState<ProColumns<ClassRegisterTableItem>[]>([]);
  const formRef = useRef<ProFormInstance>();
  const [userModalData, setUserModalData] = useState<{
    userName: string;
    userId: number;
    groupId: number;
  } | null>(null);
  const intl = useIntl();
  const actionRef = useRef<ActionType>();
  const { checkPermission } = usePermissions();
  const [togglingScheduleId, setTogglingScheduleId] = useState<number | null>(null);
  // Group-wide source of truth for the bulk "mark group" summary row. Kept in
  // sync with individual checkbox changes so the header state updates live.
  const [attendanceBySchedule, setAttendanceBySchedule] = useState<
    Record<number, Record<number, API.AttendanceValue>>
  >({});
  const [groupStudentIds, setGroupStudentIds] = useState<number[]>([]);

  const handleAttendanceChange = (
    scheduleId: number,
    studentId: number,
    value: API.AttendanceValue,
  ) =>
    setAttendanceBySchedule((prev) => ({
      ...prev,
      [scheduleId]: { ...(prev[scheduleId] ?? {}), [studentId]: value },
    }));

  const handleBulkAttendance = async (scheduleId: number, checked: boolean) => {
    setTogglingScheduleId(scheduleId);
    try {
      const res = await bulkChangeAttendance(scheduleId, checked ? AttendanceValue.PRESENT : null);
      if (res.success) {
        // Optimistic: rewrite only non-frozen rows; excused-absence and
        // present-not-exercising are frozen (deliberate per-student statuses).
        setAttendanceBySchedule((prev) => {
          const current = prev[scheduleId] ?? {};
          const next: Record<number, API.AttendanceValue> = {};
          groupStudentIds.forEach((id) => {
            if (isFrozenAttendance(current[id] ?? null)) {
              next[id] = current[id];
            } else if (checked) {
              next[id] = AttendanceValue.PRESENT;
            }
            // unchecked & non-frozen -> omit == empty (absent)
          });
          return { ...prev, [scheduleId]: next };
        });
        // Await the refetch so the header stays disabled until server truth is
        // re-seeded — prevents a concurrent bulk toggle racing the reload.
        await actionRef.current?.reload();
      } else {
        message.error(intl.formatMessage({ id: 'bulkAttendanceError' }));
      }
    } catch {
      message.error(intl.formatMessage({ id: 'bulkAttendanceError' }));
    } finally {
      setTogglingScheduleId(null);
    }
  };

  const showDeleteConfirmationModal = (columnTitle: string, onConfirm: () => void) => {
    Modal.confirm({
      title: intl.formatMessage({ id: 'scheduleDeleteConfirm' }, { columnId: columnTitle }),
      okText: intl.formatMessage({ id: 'delete' }),
      cancelText: intl.formatMessage({ id: 'cancel' }),
      onOk: onConfirm,
    });
  };

  const handleDeleteColumn = (id: number, title: string) => {
    showDeleteConfirmationModal(title, () => {
      removeAttendanceColumn(id);
      actionRef.current?.reload();
    });
  };

  // Keeps the URL's `group_id` and the shown group in step. The tab stays mounted
  // after its first visit, so both directions are needed: a navigation that brings
  // a group (e.g. a Student Record link) shows it, and a group picked in the
  // filter (or a tab switch that dropped the param) is written back to the URL.
  const isActiveTab = tab === 'class-register';
  const lastSearchRef = useRef(location.search);
  // The search this effect has just written itself, so the change it causes isn't
  // mistaken for a navigation. It only counts for the very next change.
  const writtenSearchRef = useRef<string>();
  useEffect(() => {
    const searchChanged = lastSearchRef.current !== location.search;
    lastSearchRef.current = location.search;
    const ownWrite = location.search.replace(/^\?/, '') === writtenSearchRef.current;
    if (searchChanged) writtenSearchRef.current = undefined;
    if (!isActiveTab || selectedGroupId === undefined) return;

    const urlGroupId = parseGroupId(location.search, groupIds);
    const navigated = searchChanged && !ownWrite;
    if (
      navigated &&
      urlGroupId !== undefined &&
      (urlGroupId !== selectedGroupId || formRef.current?.getFieldValue('full_name'))
    ) {
      // A link opens the whole Subject Group, so drop any leftover name search,
      // also when the link is to the group already shown.
      formRef.current?.setFieldsValue({ group_id: urlGroupId, full_name: undefined });
      formRef.current?.submit();
      return;
    }
    if (urlGroupId !== selectedGroupId) {
      const search = buildGroupSearch(location.search, selectedGroupId);
      writtenSearchRef.current = search;
      history.replace({ pathname: location.pathname, search });
    }
  }, [isActiveTab, location.pathname, location.search, selectedGroupId, groupIds]);

  const columns: ProColumns<ClassRegisterTableItem>[] = useMemo(
    () => [
      {
        title: <FormattedMessage id="group" />,
        dataIndex: 'group_id',
        hideInTable: true,
        valueType: 'select',
        fieldProps: {
          options: groupOptions,
          allowClear: false,
        },
      },
      {
        title: <FormattedMessage id="surnameAndName" defaultMessage="Name and surname" />,
        dataIndex: 'full_name',
        fixed: 'left',
      },
      ...dynamicCols,
      {
        hideInSearch: true,
        title: <FormattedMessage id="pages.searchTable.titleOption" />,
        dataIndex: 'option',
        valueType: 'option',
        fixed: 'right',
        width: 60,
        render: (_n, record) => (
          <>
            <Tooltip title={<FormattedMessage id="notes" defaultMessage="notes" />}>
              <Button
                type="primary"
                icon={<EditOutlined />}
                onClick={() => {
                  if (!record.final_grades) return;
                  setUserModalData({
                    userName: record.full_name,
                    userId: record.id,
                    groupId: record.final_grades.group_id,
                  });
                }}
              />
            </Tooltip>
          </>
        ),
      },
    ],
    [groupOptions, dynamicCols],
  );

  return (
    <>
      {userModalData?.userId && (
        <BookmarkNoteModal
          visible={!!userModalData.userId}
          onClose={() => setUserModalData(null)}
          user={{
            name: userModalData.userName,
            userId: userModalData.userId,
            groupId: userModalData.groupId,
          }}
        />
      )}
      {/* Lock the whole table while a bulk toggle + reload runs: the mask sets
          pointer-events:none on the content, so no per-student write can race
          the bulk write. */}
      <Spin spinning={togglingScheduleId !== null}>
        <AutoSearchProTable<ClassRegisterTableItem>
          sticky
          className="table-standalone"
          formRef={formRef}
          form={{ initialValues: { group_id: initialGroupId } }}
          request={async ({ group_id = initialGroupId, full_name = '' }) => {
            const finalGradesRes = await fetchGroupFinalGrades([group_id]);
            const selectedGroup = groupOptions.find(({ value }) => value === group_id);
            if (
              !finalGradesRes.success ||
              !hasClassRegister(group_id, finalGradesRes.data) ||
              semester_subject_id === null
            ) {
              message.error(
                intl.formatMessage(
                  { id: 'groupDataMissing' },
                  { group_name: selectedGroup?.label },
                ),
              );

              return { data: [], total: 0, success: false };
            }

            const [
              studentUserGroupRes,
              groupAttendanceScheduleRes,
              examsRes,
              tutorGradesRes,
              gradeTermsRes,
              subjectGradeScalesRes,
            ] = await Promise.all([
              fetchStudentUserGroup(group_id),
              fetchGroupAttendanceSchedule(group_id),
              fetchExams({ group_id, per_page: -1 }),
              fetchSubjectTutorGrades(semester_subject_id, finalGradesRes.data?.[0]?.tutor_id),
              fetchGradeTerms(),
              fetchSubjectGradeScales(finalGradesRes.data?.[0]?.s_subject_scale_form_id),
            ]);

            if (
              !studentUserGroupRes.success ||
              !groupAttendanceScheduleRes.success ||
              !examsRes.success ||
              !tutorGradesRes.success ||
              !gradeTermsRes.success ||
              !subjectGradeScalesRes.success ||
              !selectedGroup
            ) {
              message.error(
                intl.formatMessage(
                  { id: 'groupDataMissing' },
                  { group_name: selectedGroup?.label },
                ),
              );

              return { data: [], total: 0, success: false };
            }
            setSelectedGroupId(selectedGroup.value);

            /* Group-wide source of truth for the bulk "mark group" summary row:
             the full roster (teacher-filtered, but independent of the name
             search) plus the current attendance value per schedule/student. */
            const groupStudents = studentUserGroupRes.data.users.filter(
              ({ id, academic_teacher_id }) =>
                isGroupStudent(academic_teacher_id, id, finalGradesRes.data),
            );
            setGroupStudentIds(groupStudents.map(({ id }) => id));
            setAttendanceBySchedule(
              groupAttendanceScheduleRes.data.reduce<
                Record<number, Record<number, API.AttendanceValue>>
              >((acc, schedule) => {
                acc[schedule.id] = schedule.attendances.reduce<Record<number, API.AttendanceValue>>(
                  (map, { user_id, value }) => {
                    map[user_id] = value;
                    return map;
                  },
                  {},
                );
                return acc;
              }, {}),
            );

            /* COLS */
            const attendanceCols = getAttendanceCols({
              groupAttendanceSchedule: groupAttendanceScheduleRes.data,
              handleDeleteColumn,
              scheduleDeletePermission:
                checkPermission(PERMISSIONS.PCGSchedulesDelete) ||
                checkPermission(PERMISSIONS.PCGSchedulesDeleteOwn),
              onAttendanceChange: handleAttendanceChange,
            });
            const examsCols = getExamsCols(examsRes.data);
            const finalGradeCols = getFinalGradesCols(
              gradeTermsRes.data,
              subjectGradeScalesRes.data,
            );

            setDynamicCols([
              attendanceCols,
              examsCols,
              finalGradeCols,
              {
                title: <FormattedMessage id="weighted_average" />,
                hideInSearch: true,
                dataIndex: 'weighted_average',
                align: 'center',
                width: 100,
              },
              {
                title: <FormattedMessage id="proposed_grade" />,
                hideInSearch: true,
                dataIndex: 'proposed_grade',
                align: 'center',
                width: 100,
              },
            ]);

            const data = studentUserGroupRes.data.users
              .reduce<ClassRegisterTableItem[]>(
                (acc, { id, academic_teacher_id, first_name, last_name }) => {
                  const studentFullName = `${last_name} ${first_name}`;

                  if (
                    !isGroupStudent(academic_teacher_id, id, finalGradesRes.data) ||
                    !studentFullName.toLowerCase().includes(full_name.toLowerCase())
                  )
                    return acc;

                  const studentAttendances = getStudentAttendances(
                    groupAttendanceScheduleRes.data,
                    id,
                  );

                  const studentExams = getStudentExamsFromExams(examsRes.data, id);

                  const studentFinalGrades = getStudentFinalGrades(finalGradesRes.data, id);

                  const tutorScales =
                    getScalesBySubjectScaleFormId(
                      studentFinalGrades?.s_subject_scale_form_id ?? 0,
                      tutorGradesRes.data.grade_scale ?? [],
                    ) ?? [];

                  const proposed_grade = getProposedGrade(studentExams, tutorScales);

                  const weighted_average = getWeightedAverage(studentExams);

                  const studentExamResults = getStudentExamResults(studentExams);

                  const finalGrades = getFinalGrades(studentFinalGrades);

                  return [
                    ...acc,
                    {
                      id,
                      full_name: studentFullName,
                      ...studentAttendances,
                      ...studentExamResults,
                      ...finalGrades,
                      weighted_average,
                      proposed_grade,
                      final_grades: studentFinalGrades,
                    },
                  ];
                },
                [],
              )
              // sort alphabetically
              .sort((a, b) => a.full_name.localeCompare(b.full_name));

            return { data, total: data.length, success: true };
          }}
          columns={columns}
          summary={() => {
            const cells = getAttendanceSummaryCells({
              dynamicCols,
              attendanceBySchedule,
              groupStudentIds,
              togglingScheduleId,
              onToggle: handleBulkAttendance,
            });

            if (!cells.length) return null;

            return (
              <Table.Summary fixed="top">
                <Table.Summary.Row>{cells}</Table.Summary.Row>
              </Table.Summary>
            );
          }}
          headerTitle={
            <FormattedMessage
              id="classRegisterTitleWithGroupName"
              values={{ groupName: selectedGroupName }}
            />
          }
          search={{ layout: 'vertical' }}
          scroll={{ x: 1500 }}
          actionRef={actionRef}
          pagination={{
            defaultPageSize: TEACHER_SUBJECTS_PAGE_SIZE,
            onChange: () => actionRef.current?.reload(),
          }}
          rowKey="id"
        />
      </Spin>
    </>
  );
};
