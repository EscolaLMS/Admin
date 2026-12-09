// Search filters of a Semester Subject's Students tab, as kept in the URL so the
// search survives a refresh or leaving the subject and coming back.
export type StudentsFilters = {
  groups?: number[];
  first_name?: string;
  last_name?: string;
  email?: string;
};
