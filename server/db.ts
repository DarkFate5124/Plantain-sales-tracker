import pg from 'pg';
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL');
export const pool = new pg.Pool({connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC'});
// a sleeping database drops idle connections; this must not stop the server
pool.on('error', e => console.error(e.message));
