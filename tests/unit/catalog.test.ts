import { describe, expect, it } from 'vitest';
import balance from '../../data/balance/BALANCE_CONFIG.json';
import map from '../../data/maps/THE_FRONTIER.json';
import catalog from '../../data/units/UNIT_DATABASE.json';
import { loadCatalog, validateCatalog } from '@star-realms/simulation';

function sources() {
  return structuredClone({ catalog, balance, map });
}

describe('design data validation', () => {
  it('loads the inherited data using only the canonical balance', () => {
    const input = sources();
    Object.assign(input.catalog.balance_config, { starting_authority: 999 });
    const parsed = validateCatalog(input);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.units).toHaveLength(50);
    expect(parsed.data?.finiteQuantity).toBe(80);
    expect(parsed.data?.balance.starting_authority).toBe(50);
    expect(parsed.data?.balance.simulation_hz).toBe(20);
    expect(parsed.data?.map.objectives).toHaveLength(9);
    expect(Object.isFrozen(loadCatalog().data?.units[0])).toBe(true);
  });

  it('reports duplicate IDs and an incorrect finite market quantity', () => {
    const input = sources();
    const [first, second] = input.catalog.units.filter(unit => unit.market === 'finite');
    if (!first || !second) throw new Error('Expected two finite designs');
    second.id = first.id;
    second.original_quantity = (second.original_quantity ?? 0) + 1;
    const result = validateCatalog(input);

    expect(result.error?.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ message: expect.stringContaining('Duplicate unit ID') }),
      expect.objectContaining({ message: 'Expected 80 finite market cards, found 81' }),
    ]));
  });

  it('rejects negative costs and both kinds of capacity', () => {
    const input = sources();
    Object.assign(input.catalog.units[0]!, { trade_cost: -1, capacity_used: -1, capacity_provided: -1 });
    const result = validateCatalog(input);

    expect(result.error?.issues.map(issue => issue.path)).toEqual(expect.arrayContaining([
      ['catalog', 'units', 0, 'trade_cost'],
      ['catalog', 'units', 0, 'capacity_used'],
      ['catalog', 'units', 0, 'capacity_provided'],
    ]));
  });

  it('rejects missing core designs, out-of-bounds positions and unresolved references', () => {
    const input = sources();
    input.catalog.units = input.catalog.units.filter(unit => unit.id !== 'scout');
    Object.assign(input.map.objectives[0]!, {
      id: 'b', x: 6001, owner: 'missing', pirates: { unknown: 1 },
    });
    const result = validateCatalog(input);

    expect(result.error?.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ message: 'Missing required starter unit: scout' }),
      expect.objectContaining({ message: 'Duplicate map entity ID: b' }),
      expect.objectContaining({ message: 'X coordinate is outside map bounds' }),
      expect.objectContaining({ message: 'Unknown homeworld: missing' }),
      expect.objectContaining({ message: 'Unknown pirate type: unknown' }),
    ]));
  });

  it('accepts legacy empty terrain and validates explicit field extents and IDs', () => {
    const input = sources();
    const explicit = {
      ...input.map,
      terrain: [{ id: 'outer_belt', x: 1400, y: 740, type: 'asteroid_field', radius: 160, blocksMovement: true }],
    };
    expect(validateCatalog({ ...input, map: explicit }).data?.map.terrain).toEqual(explicit.terrain);
    expect(validateCatalog(input).data?.map.terrain).toEqual([]);
    const invalid = { ...explicit, terrain: [{ ...explicit.terrain[0], id: 'a', x: 33 }] };
    const issues = validateCatalog({ ...input, map: invalid }).error?.issues;
    expect(issues?.map(issue => issue.message)).toEqual(expect.arrayContaining([
      'Duplicate map entity ID: a', 'Terrain extent is outside map bounds',
    ]));
  });

  it('rejects invalid timing and divergent map dimensions', () => {
    const input = sources();
    input.balance.visibility_hz = 7;
    input.map.height = 3999;
    const result = validateCatalog(input);

    expect(result.error?.issues.map(issue => issue.path)).toEqual(expect.arrayContaining([
      ['balance', 'visibility_hz'],
      ['map', 'height'],
    ]));
  });
});
