import { describe, expect, it } from '@jest/globals';

import { buildStudentsSearch, parseStudentsFilters } from './helpers';

describe('parseStudentsFilters', () => {
  const groupIds = [10, 20, 30];

  it('reads the Students tab search from the query string', () => {
    expect(
      parseStudentsFilters(
        '?groups=10&groups=30&first_name=Anna&last_name=Nowak&email=an%40x.pl',
        groupIds,
      ),
    ).toEqual({ groups: [10, 30], first_name: 'Anna', last_name: 'Nowak', email: 'an@x.pl' });
  });

  it('returns no filters for an empty query string', () => {
    expect(parseStudentsFilters('', groupIds)).toEqual({});
  });

  it('keeps only groups that belong to the Semester Subject', () => {
    expect(parseStudentsFilters('?groups=10&groups=99&groups=abc', groupIds)).toEqual({
      groups: [10],
    });
    expect(parseStudentsFilters('?groups=99', groupIds)).toEqual({});
  });

  it('ignores empty text params', () => {
    expect(parseStudentsFilters('?first_name=&email=', groupIds)).toEqual({});
  });
});

describe('buildStudentsSearch', () => {
  it('writes the applied filters, one param per group', () => {
    expect(
      buildStudentsSearch('', { groups: [10, 30], first_name: 'Anna', email: 'an@x.pl' }),
    ).toBe('groups=10&groups=30&first_name=Anna&email=an%40x.pl');
  });

  it('removes filters that were cleared and keeps unrelated params', () => {
    expect(
      buildStudentsSearch('?page=2&groups=10&first_name=Anna&last_name=Nowak', {
        last_name: 'Kowal',
      }),
    ).toBe('page=2&last_name=Kowal');
    expect(buildStudentsSearch('?groups=10&first_name=Anna', {})).toBe('');
  });

  it('round-trips with parseStudentsFilters', () => {
    const filters = { groups: [20], last_name: 'Nowak' };
    expect(parseStudentsFilters(buildStudentsSearch('', filters), [10, 20])).toEqual(filters);
  });
});
