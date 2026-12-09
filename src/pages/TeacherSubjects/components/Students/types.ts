// One row of the Students tab: a Student Record (a student in one Subject Group).
export type StudentRecordRow = {
  group_id: number;
  group_name: string;
  user_id: number;
  first_name: string;
  last_name: string;
  email: string;
  has_class_register: boolean;
};

// Search filters of a Semester Subject's Students tab, as kept in the URL so the
// search survives a refresh or leaving the subject and coming back.
export type StudentsFilters = {
  groups?: number[];
  first_name?: string;
  last_name?: string;
  email?: string;
};
