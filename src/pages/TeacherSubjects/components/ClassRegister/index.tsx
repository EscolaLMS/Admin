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
  dropUserIdSearch,
  getRowPage,
  isFrozenAttendance,
  parseGroupId,
  parseUserId,
  resolveGroupId,
} from './helpers';
import styles from './index.less';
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

// How long the Student Record a link scrolled to stays highlighted.
const HIGHLIGHT_DURATION_MS = 3000;

export const ClassRegister: React.FC = () => {
  const { teacherSubjectData, semester_subject_id } = useTeacherSubject();
  const location = useLocation();
  const { tab } = useParams<{ tab?: string }>();
  const groupIds = useMemo(
    () => (teacherSubjectData?.groups ?? []).map(({ id }) => id),
    [teacherSubjectData?.groups],
  );
  // The tab mounts lazily on first visit, so the URL at mount time is the one
  // that opened it (e.g. the link from a Student Record on the Students tab).
  const [initialGroupId] = useState(() => resolveGroupId(location.search, groupIds));
  const [dynamicCols, setDynamicCols] = useState<ProColumns<ClassRegisterTableItem>[]>([]);
  const [selectedGroupName, setSelectedGroupName] = useState(
    teacherSubjectData?.groups?.find(({ id }) => id === initialGroupId)?.name,
  );
  // Group whose data the table currently shows; undefined until the first load.
  const [selectedGroupId, setSelectedGroupId] = useState<number>();
  const formRef = useRef<ProFormInstance>();
  // Student Record to bring into view once the register next loads (from a
  // Student Record link's `user_id`); cleared once handled.
  const scrollTargetRef = useRef(parseUserId(location.search));
  const [highlightedUserId, setHighlightedUserId] = useState<number>();
  const tableWrapperRef = useRef<HTMLDivElement>(null);
  // New object per request so the same student can be scrolled to twice.
  const [scrollRequest, setScrollRequest] = useState<{ userId: number }>();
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

  const groupOptions = useMemo(
    () => (teacherSubjectData?.groups ?? []).map(({ id, name }) => ({ value: id, label: name })),
    [teacherSubjectData?.groups],
  );

  // Keeps the URL's `group_id` and the shown group in step. The tab stays mounted
  // after its first visit, so both directions are needed: a navigation that brings
  // a different group (e.g. a Student Record link) switches the table to it, and
  // a group picked in the filter (or a tab switch that dropped the param) is
  // written back to the URL.
  const isActiveTab = tab === 'class-register';
  const lastSearchRef = useRef(location.search);
  useEffect(() => {
    const searchChanged = lastSearchRef.current !== location.search;
    lastSearchRef.current = location.search;
    if (!isActiveTab || selectedGroupId === undefined) return;

    const urlGroupId = parseGroupId(location.search, groupIds);
    const urlUserId = parseUserId(location.search);
    if (
      searchChanged &&
      urlGroupId !== undefined &&
      (urlGroupId !== selectedGroupId || urlUserId !== undefined)
    ) {
      // A link opens the whole Subject Group, so drop any leftover name search;
      // reload even for the shown group when it names a student to scroll to.
      scrollTargetRef.current = urlUserId;
      formRef.current?.setFieldsValue({ group_id: urlGroupId, full_name: undefined });
      formRef.current?.submit();
      return;
    }
    if (urlGroupId !== selectedGroupId) {
      history.replace({
        pathname: location.pathname,
        search: buildGroupSearch(location.search, selectedGroupId),
      });
    }
  }, [isActiveTab, location.pathname, location.search, selectedGroupId, groupIds]);

  // Runs after the render that put the loaded rows (and the student's page) on
  // screen, so the row element exists by now.
  useEffect(() => {
    if (!scrollRequest) return undefined;
    setHighlightedUserId(scrollRequest.userId);
    tableWrapperRef.current
      ?.querySelector(`tr[data-row-key="${scrollRequest.userId}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const timeout = setTimeout(() => setHighlightedUserId(undefined), HIGHLIGHT_DURATION_MS);
    return () => clearTimeout(timeout);
  }, [scrollRequest]);

  // Takes the pending Student Record to scroll to (if any) and drops its
  // `user_id` from the URL, so a refresh or a later load doesn't scroll again.
  const takeScrollTarget = (): number | undefined => {
    const userId = scrollTargetRef.current;
    if (userId === undefined) return undefined;
    scrollTargetRef.current = undefined;
    history.replace({
      pathname: history.location.pathname,
      search: dropUserIdSearch(history.location.search),
    });
    return userId;
  };

  // The register loads the whole group and pages it on the client, so the
  // Student Record's page is known here.
  const scrollToTargetOnLoad = (rows: ClassRegisterTableItem[]) => {
    const userId = takeScrollTarget();
    if (userId === undefined) return;

    const pageSize = actionRef.current?.pageInfo?.pageSize ?? TEACHER_SUBJECTS_PAGE_SIZE;
    const page = getRowPage(
      rows.map(({ id }) => id),
      userId,
      pageSize,
    );
    if (page === undefined) return;
    // Pass the total too: setPageInfo merges into the pageInfo of the previous
    // load, and a stale (smaller) total from another group would make antd
    // clamp the page so the row never renders.
    actionRef.current?.setPageInfo?.({ current: page, total: rows.length });
    setScrollRequest({ userId });
  };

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
      {/* Wrapper only scopes the scroll-into-view row lookup to this table. */}
      <div ref={tableWrapperRef}>
        {/* Lock the whole table while a bulk toggle + reload runs: the mask sets
          pointer-events:none on the content, so no per-student write can race
          the bulk write. */}
        <Spin spinning={togglingScheduleId !== null}>
          <AutoSearchProTable<ClassRegisterTableItem>
            sticky
            className="table-standalone"
            rowClassName={({ id }) => (id === highlightedUserId ? styles.highlightedRow : '')}
            onLoad={scrollToTargetOnLoad}
            formRef={formRef}
            form={{ initialValues: { group_id: initialGroupId } }}
            request={async ({ group_id = initialGroupId, full_name = '' }) => {
              const finalGradesRes = await fetchGroupFinalGrades([group_id]);
              const selectedGroup = groupOptions.find(({ value }) => value === group_id);
              if (
                !finalGradesRes.success ||
                finalGradesRes.data[0] === undefined ||
                semester_subject_id === null
              ) {
                message.error(
                  intl.formatMessage(
                    { id: 'groupDataMissing' },
                    { group_name: selectedGroup?.label },
                  ),
                );

                takeScrollTarget();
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

                takeScrollTarget();
                return { data: [], total: 0, success: false };
              }
              setSelectedGroupName(selectedGroup.label);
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
                  acc[schedule.id] = schedule.attendances.reduce<
                    Record<number, API.AttendanceValue>
                  >((map, { user_id, value }) => {
                    map[user_id] = value;
                    return map;
                  }, {});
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
      </div>
    </>
  );
};
