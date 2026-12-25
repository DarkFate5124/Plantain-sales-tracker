// Creates the tables and her login. Safe to run again.
import {readFileSync, readdirSync} from 'node:fs';
import {pool} from './db.js';
import {hashPassword} from './app.js';
const c = await pool.connect();
await c.query('create table if not exists migrations(name text primary key)');
for (const name of readdirSync('db').sort()) {
  if ((await c.query('select 1 from migrations where name=$1', [name])).rowCount) continue;
  await c.query('begin');
  await c.query(readFileSync(`db/${name}`, 'utf8'));
  await c.query('insert into migrations values($1)', [name]);
  await c.query('commit');
}
const {OWNER_USERNAME: u, OWNER_PASSWORD: p} = process.env;
if (u && p) {
  if (p.length < 10) throw new Error('Use a password of 10 or more characters');
  await c.query(
    'insert into users(username,password_hash) values($1,$2) on conflict(username) do update set password_hash=excluded.password_hash',
    [u, hashPassword(p)],
  );
}
c.release();
await pool.end();
console.log('Database ready');
