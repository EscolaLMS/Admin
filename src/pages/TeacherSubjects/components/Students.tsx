import { getGroupFinalGrades as fetchGroupFinalGrades } from '@/services/escola-lms/grades';
import { ReadOutlined } from '@ant-design/icons';
import { type ProColumns } from '@ant-design/pro-table';
import { Button, Tooltip } from 'antd';
import type { DefaultOptionType } from 'antd/lib/select';
import React, { useMemo } from 'react';
import { FormattedMessage, Link } from 'umi';

import AutoSearchProTable from '@/components/AutoSearchProTable';
import { allStudentsAndGroups as fetchAllStudentsAndGroups } from '@/services/escola-lms/student_user_groups';
import { useTeacherSubject } from '../context';
import { classRegisterPath, hasClassRegister } from './ClassRegister/helpers';
import { CreateTeamsChatButton } from './CreateTeamsChatButton';
import { TEACHER_SUBJECTS_PAGE_SIZE } from './consts';

interface TableDataProps {
  group_id: number;
  group_name: string;
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  has_class_register: boolean;
}

interface TableParams {
  groups: number[];
  first_name: string;
  last_name: string;
  email: string;
}

export const TableColumns: ProColumns<TableDataProps>[] = [
  {
    title: <FormattedMessage id="ID" defaultMessage="ID" />,
    dataIndex: 'user_id',
    hideInSearch: true,
    width: '80px',
  },
  {
    title: <FormattedMessage id="first_name" defaultMessage="First name" />,
    dataIndex: 'first_name',
  },
  {
    title: <FormattedMessage id="last_name" defaultMessage="Last name" />,
    dataIndex: 'last_name',
  },
  {
    title: <FormattedMessage id="email" defaultMessage="email" />,
    dataIndex: 'email',
  },
  {
    title: <FormattedMessage id="groupName" defaultMessage="Group name" />,
    dataIndex: 'group_name',
    hideInSearch: true,
  },
];

const getGroupsOptions = (subjectGroups: API.SubjectGroups[]): DefaultOptionType[] =>
  subjectGroups.map(({ id, name }) => ({
    label: name,
    value: id,
  }));

const getTableData = (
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

export const Students: React.FC = () => {
  const { teacherSubjectData, semester_subject_id } = useTeacherSubject();

  const groupOptions = useMemo(
    () => getGroupsOptions(teacherSubjectData?.groups ?? []),
    [teacherSubjectData?.groups],
  );

  return (
    <AutoSearchProTable<TableDataProps, TableParams>
      className="table-standalone"
      rowKey={(record) => `${record.group_id}-${record.user_id}`}
      search={{ layout: 'vertical' }}
      pagination={{ defaultPageSize: TEACHER_SUBJECTS_PAGE_SIZE }}
      request={async ({ groups, first_name = '', last_name = '', email = '' }) => {
        const response = await fetchAllStudentsAndGroups({
          parent_id: teacherSubjectData?.group_id,
          id: groups,
        });

        if (!response.success) {
          return { data: [], total: 0, success: false };
        }

        const finalGradesRes = await fetchGroupFinalGrades(response.data.map((group) => group.id));
        if (!finalGradesRes.success) {
          return { data: [], success: false };
        }

        const tableData = getTableData(response.data, finalGradesRes.data).filter(
          (record) =>
            record.first_name.toLowerCase().includes(first_name.toLowerCase()) &&
            record.last_name.toLowerCase().includes(last_name.toLowerCase()) &&
            record.email.toLowerCase().includes(email.toLowerCase()),
        );

        return { data: tableData, total: tableData.length, success: true };
      }}
      columns={[
        {
          title: <FormattedMessage id="groups" defaultMessage="Groups" />,
          dataIndex: 'groups',
          hideInTable: true,
          filterMultiple: true,
          valueType: 'select',
          fieldProps: {
            options: groupOptions,
            mode: 'multiple',
          },
        },
        ...TableColumns,
        {
          hideInSearch: true,
          title: <FormattedMessage id="msTeams" />,
          dataIndex: 'teamsLink',
          valueType: 'option',
          render: (_n, record) => [
            <CreateTeamsChatButton key="teamsChat" student_id={record.user_id} />,
          ],
        },
        {
          hideInSearch: true,
          title: <FormattedMessage id="class-register" defaultMessage="Class register" />,
          dataIndex: 'classRegisterLink',
          valueType: 'option',
          render: (_n, record) => {
            if (semester_subject_id === null) return [];
            const button = (
              <Tooltip
                title={
                  record.has_class_register ? (
                    <FormattedMessage id="class-register" defaultMessage="Class register" />
                  ) : (
                    <FormattedMessage
                      id="classRegisterUnavailable"
                      defaultMessage="This group has no class register (no final grades)"
                    />
                  )
                }
              >
                <Button
                  type="primary"
                  icon={<ReadOutlined />}
                  disabled={!record.has_class_register}
                />
              </Tooltip>
            );
            // Only an enabled button links: a disabled one inside a Link would still navigate.
            return [
              record.has_class_register ? (
                <Link
                  key="classRegister"
                  to={classRegisterPath(semester_subject_id, record.group_id)}
                >
                  {button}
                </Link>
              ) : (
                <React.Fragment key="classRegister">{button}</React.Fragment>
              ),
            ];
          },
        },
      ]}
    />
  );
};
