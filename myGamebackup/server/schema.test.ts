import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, test } from 'bun:test';

const migrationUrl = new URL('../supabase/migrations/202611290001_online_game_core.sql', import.meta.url);

describe('Supabase SQL migration', () => {
  test('creates the matching save schema with client access denied', async () => {
    const db = new PGlite();
    try {
      await db.exec('create role anon; create role authenticated; create role service_role;');
      await db.exec(await readFile(migrationUrl, 'utf8'));

      const columns = await db.query<{ table_name: string; column_name: string }>(
        `select table_name, column_name from information_schema.columns
         where table_schema = 'public' and table_name in ('players', 'saves')`
      );
      const names = new Set(columns.rows.map((row) => `${row.table_name}.${row.column_name}`));
      expect(names.has('players.score_verified')).toBe(true);
      expect(names.has('saves.state')).toBe(true);
      expect(names.has('saves.coins')).toBe(true);

      const grants = await db.query<{ anon_can_read: boolean; service_can_read: boolean }>(
        `select has_table_privilege('anon', 'public.saves', 'SELECT') as anon_can_read,
                has_table_privilege('service_role', 'public.saves', 'SELECT') as service_can_read`
      );
      expect(grants.rows[0]?.anon_can_read).toBe(false);
      expect(grants.rows[0]?.service_can_read).toBe(true);
    } finally {
      await db.close();
    }
  }, 15_000);
});
