import {PGlite} from '@electric-sql/pglite';
import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApp, hashPassword} from '../server/app.js';

const db = new PGlite();
for (const f of readdirSync('db').sort()) await db.exec(readFileSync(`db/${f}`, 'utf8'));
await db.query('insert into users(username,password_hash) values($1,$2)', ['owner', hashPassword('sample-password')]);
const app = createApp((s, v) => db.query(s, v as any[]) as any, 'x'.repeat(32), false).listen(0);
const base = `http://localhost:${(app.address() as any).port}`;
let cookie = '';
const call = (path: string, body?: object) =>
  fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {'content-type': 'application/json', cookie},
    body: body && JSON.stringify(body),
  });

assert.equal((await call('/api/dashboard')).status, 401);
assert.equal((await call('/login', {username: 'owner', password: 'wrong'})).status, 401);
const ok = await call('/login', {username: 'owner', password: 'sample-password'});
cookie = ok.headers.get('set-cookie')!.split(';')[0];
const request_id = randomUUID();
for (let i = 0; i < 2; i++) assert.equal((await call('/api/save_customer', {request_id, name: 'Ama'})).status, 200);
assert.equal((await (await call('/api/customers')).json()).length, 1);
const bad = await call('/api/record_money', {request_id: randomUUID(), what: 'owner_out', acc: 'cash', amt: 0});
assert.deepEqual(await bad.json(), {error: 'Enter an amount'});
assert.equal((await call('/api/users')).status, 404);
assert.equal((await call('/api/dashboard')).status, 200);
assert.match(await (await call('/')).text(), /Plantain Manager/);
const csv = await call('/api/export?table=customers');
assert.match(await csv.text(), /"Ama"/);
assert.equal((await call('/api/export?table=users')).status, 404);
cookie = '';
assert.equal((await call('/api/export?table=customers')).status, 401);
assert.equal((await call('/api/dashboard')).status, 401);
cookie = ok.headers.get('set-cookie')!.split(';')[0];
for (const view of ['stock_history', 'receipt_lines']) assert.equal((await call(`/api/${view}`)).status, 200);
await db.query('update users set password_hash=$1', [hashPassword('a-new-password')]);
assert.equal((await call('/api/dashboard')).status, 401); // old session ends
app.close();
console.log('Server tests passed');
