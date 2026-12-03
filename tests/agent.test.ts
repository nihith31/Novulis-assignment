import { describe, expect, it } from 'vitest';
import { validate } from '../api/feedback';

const rows = [{ rep: 1, criterion: 'depth', result: 'meets', value: 1.08, time: 2.15 }];
const out = (summary: string, criterion = 'depth') => ({ summary, priorities: [{ criterion, action: 'Keep it up.' }] });

describe('agent output check', () => {
  it('accepts grounded text', () => expect(validate(out('Depth met at 2.15 s, reference p. 15.'), rows, '"page":15 2.15')).toBeNull());
  it('rejects an invented threshold', () => expect(validate(out('Keep your back at 30 degrees.'), rows, '"page":15')).toMatch(/30/));
  it('rejects camera advice that is not in the reference', () =>
    expect(validate(out('Film from an angle where the shoulder stays visible.'), rows, '')).toMatch(/camera/));
  it('rejects an unknown criterion', () => expect(validate(out('Fine.', 'ankle_mobility'), rows, '')).toMatch(/unknown/));
});
