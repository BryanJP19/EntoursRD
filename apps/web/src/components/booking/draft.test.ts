import { describe, expect, it } from 'vitest';
import { emptyDraft, syncParticipants } from './draft';

describe('syncParticipants', () => {
  it('crea filas para adultos y niños y usa al titular como primer adulto', () => {
    const d = { ...emptyDraft('x'), adults: 2, children: 1, customer: { ...emptyDraft().customer, firstName: 'Ana', lastName: 'Pérez' } };
    const p = syncParticipants(d);
    expect(p.map((x) => x.type)).toEqual(['ADULT', 'ADULT', 'CHILD']);
    expect(p[0].fullName).toBe('Ana Pérez');
  });
  it('conserva lo escrito al cambiar cantidades', () => {
    const d = { ...emptyDraft('x'), adults: 2, children: 0 };
    d.participants = syncParticipants(d);
    d.participants[1].fullName = 'Luis Díaz';
    const shrunk = syncParticipants({ ...d, adults: 1 });
    expect(shrunk).toHaveLength(1);
    const grown = syncParticipants({ ...d, adults: 3 });
    expect(grown[1].fullName).toBe('Luis Díaz');
  });
});
