import { getGroupFinalGrades as fetchGroupFinalGrades } from '@/services/escola-lms/grades';
import { ReadOutlined } from '@ant-design/icons';
import type { ProFormInstance } from '@ant-design/pro-form';
import { type ProColumns } from '@ant-design/pro-table';
import { Button, Tooltip } from 'antd';
import type { DefaultOptionType } from 'antd/lib/select';
import React, { useEffect, useMemo, useRef } from 'react';
import { FormattedMessage, Link, history, useLocation, useParams } from 'umi';

import AutoSearchProTable from '@/components/AutoSearchProTable';
import { allStudentsAndGroups as fetchAllStudentsAndGroups } from '@/services/escola-lms/student_user_groups';
import { useTeacherSubject } from '../../context';
import { classRegisterPath, hasClassRegister } from '../ClassRegister/helpers';
import { CreateTeamsChatButton } from '../CreateTeamsChatButton';
import { TEACHER_SUBJECTS_PAGE_SIZE } from '../consts';
import { buildStudentsSearch, parseStudentsFilters } from './helpers';
import type { StudentsFilters } from './types';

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

  const location = useLocation();
  const { tab } = useParams<{ tab?: string }>();
  const isActiveTab = tab === 'students';
  const formRef = useRef<ProFormInstance>();
  // Filters of the last search, so the URL can get them back after a tab switch;
  // undefined until the first search runs.
  const appliedFiltersRef = useRef<StudentsFilters>();

  const groupOptions = useMemo(
    () => getGroupsOptions(teacherSubjectData?.groups ?? []),
    [teacherSubjectData?.groups],
  );
  const groupIds = useMemo(() => groupOptions.map(({ value }) => Number(value)), [groupOptions]);

  const writeFiltersToUrl = (filters: StudentsFilters) => {
    const search = buildStudentsSearch(history.location.search, filters);
    if (search !== history.location.search.replace(/^\?/, '')) {
      history.replace({ pathname: history.location.pathname, search });
    }
  };

  // Puts the filters into the search form (clearing the others) and searches.
  const searchWith = (filters: StudentsFilters) => {
    formRef.current?.setFieldsValue({
      groups: undefined,
      first_name: undefined,
      last_name: undefined,
      email: undefined,
      ...filters,
    });
    formRef.current?.submit();
  };

  // The search starts from the filters in the URL. They are put into the form
  // and submitted here rather than passed as the form's initialValues, so that
  // Reset still clears the filters (it resets to the initial values). The table
  // waits for this first submit (manualRequest), so it relies on ProTable having
  // set formRef by now: its search form does that while mounting, before this
  // parent effect runs. The tab mounts lazily on first visit, so the URL here is
  // the one that opened it.
  useEffect(() => {
    searchWith(parseStudentsFilters(location.search, groupIds));
  }, []);

  // Keeps the URL and the applied search in step while the tab stays mounted:
  // a navigation that brings different filters (a pasted link, Back/Forward)
  // searches with them; otherwise, e.g. after a tab switch dropped the query
  // string, the last search is written back to the URL.
  const lastSearchRef = useRef(location.search);
  useEffect(() => {
    const searchChanged = lastSearchRef.current !== location.search;
    lastSearchRef.current = location.search;
    const applied = appliedFiltersRef.current;
    if (!isActiveTab || !applied) return;

    const urlFilters = parseStudentsFilters(location.search, groupIds);
    const urlHasFilters = buildStudentsSearch('', urlFilters) !== '';
    const differsFromApplied =
      buildStudentsSearch('', urlFilters) !== buildStudentsSearch('', applied);
    if (searchChanged && urlHasFilters && differsFromApplied) {
      searchWith(urlFilters);
      return;
    }
    writeFiltersToUrl(applied);
  }, [isActiveTab, location.search]);

  return (
    <AutoSearchProTable<TableDataProps, TableParams>
      className="table-standalone"
      formRef={formRef}
      manualRequest
      rowKey={(record) => `${record.group_id}-${record.user_id}`}
      search={{ layout: 'vertical' }}
      pagination={{ defaultPageSize: TEACHER_SUBJECTS_PAGE_SIZE }}
      request={async ({ groups, first_name = '', last_name = '', email = '' }) => {
        const filters = { groups, first_name, last_name, email };
        appliedFiltersRef.current = filters;
        if (isActiveTab) writeFiltersToUrl(filters);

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
