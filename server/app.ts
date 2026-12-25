import {readFile} from 'node:fs/promises';
import {createServer, IncomingMessage} from 'node:http';
import {createHmac, randomBytes, scryptSync, timingSafeEqual} from 'node:crypto';

export type Query = (sql: string, values?: unknown[]) => Promise<{rows: any[]}>;

// Only these functions and argument names can be called from the web.
const actions: Record<string, string> = {
  complete_setup: 'p',
  save_customer: 'name phone',
  set_price: 'product price',
  create_purchase: 'supplier items note',
  buy_with_deposit: 'supplier items paid how',
  void_purchase: 'purchase',
  adjust_stock: 'product change why cost',
  create_sale: 'items cus paid how',
  void_sale: 'sale money_back',
  record_payment: 'cus amt how',
  refund_credit: 'cus amt how',
  create_order: 'cus items deposit how',
  order_payment: 'ord amt how',
  collect_order: 'ord items paid how',
  cancel_order: 'ord money_back',
  void_collection: 'sale',
  pay_supplier: 'supplier amt how',
  void_supplier_payment: 'payment',
  record_money: 'what acc amt',
  void_payment: 'payment',
};
const lists = [
  'products',
  'suppliers',
  'customers',
  'stock',
  'order_lines',
  'customer_balances',
  'customer_history',
  'supplier_history',
  'purchase_balances',
  'money_balances',
  'sale_balances',
  'order_deposits',
  'recent_entries',
  'stock_history',
  'receipt_lines',
  'app_settings',
];

const exportable = [
  'sales',
  'sale_items',
  'purchases',
  'purchase_items',
  'customers',
  'customer_payments',
  'supplier_payments',
  'customer_balances',
  'stock',
  'orders',
  'order_items',
  'inventory_movements',
  'products',
];

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
}
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function readJson(req: IncomingMessage) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('bad request');
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 50_000) throw new Error('bad request');
  }
  return JSON.parse(body);
}

export function createApp(query: Query, secret: string, secure = true) {
  if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  const sign = (v: string) => createHmac('sha256', secret).update(v).digest('hex');
  const failures = new Map<string, number[]>();
  // changing the password signs out every device
  const stamp = async () =>
    (await query("select string_agg(password_hash, ',' order by username) s from users")).rows[0].s;

  return createServer(async (req, res) => {
    const send = (code: number, data: unknown) => {
      res.writeHead(code, {'content-type': 'application/json', 'cache-control': 'no-store'});
      res.end(JSON.stringify(data));
    };
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'same-origin');
    res.setHeader(
      'content-security-policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'",
    );
    if (secure) res.setHeader('strict-transport-security', 'max-age=31536000');
    try {
      const url = new URL(req.url ?? '/', 'http://local');
      const path = url.pathname;

      // the built screens (public); all data stays behind the login below
      if (req.method === 'GET' && !path.startsWith('/api/')) {
        const extra = /^\/(sw\.js|manifest\.webmanifest|icon-(192|512)\.png)$/.exec(path);
        if (extra) {
          const type = path.endsWith('.js')
            ? 'text/javascript'
            : path.endsWith('.png')
              ? 'image/png'
              : 'application/manifest+json';
          const data = await readFile(`dist${path}`).catch(() => null);
          if (!data) return send(404, {error: 'Not found'});
          res.writeHead(200, {'content-type': type});
          return res.end(data);
        }
        const asset = /^\/assets\/[\w-]+\.(js|css)$/.exec(path);
        const file = await readFile(asset ? `dist${path}` : 'dist/index.html').catch(() => null);
        if (!file) return send(404, {error: 'Screens are not built yet'});
        res.writeHead(200, {
          'content-type': !asset ? 'text/html; charset=utf-8' : asset[1] === 'js' ? 'text/javascript' : 'text/css',
        });
        return res.end(file);
      }

      if (req.method === 'POST' && path === '/login') {
        // the last forwarded address is the one added by the host's proxy
        const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress)
          .split(',')
          .pop()!
          .trim();
        const recent = (failures.get(ip) ?? []).filter(t => t > Date.now() - 15 * 60_000);
        if (recent.length >= 5) return send(429, {error: 'Too many tries. Wait 15 minutes.'});
        const attempt = Date.now();
        recent.push(attempt);
        failures.set(ip, recent);
        const {username, password} = await readJson(req);
        const user = (await query('select password_hash from users where username=$1', [String(username)])).rows[0];
        if (!user || !same(hashPassword(String(password), user.password_hash.split(':')[0]), user.password_hash))
          return send(401, {error: 'Wrong username or password'});
        failures.delete(ip);
        const expires = String(Date.now() + 30 * 864e5);
        res.setHeader(
          'set-cookie',
          `session=${expires}.${sign(expires + (await stamp()))}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure ? '; Secure' : ''}`,
        );
        return send(200, {ok: true});
      }
      if (req.method === 'POST' && path === '/logout') {
        res.setHeader('set-cookie', 'session=; Path=/; Max-Age=0');
        return send(200, {ok: true});
      }

      const [, expires = '', mac = ''] = /session=(\d+)\.([a-f0-9]+)/.exec(req.headers.cookie ?? '') ?? [];
      if (!(Number(expires) > Date.now() && same(mac, sign(expires + (await stamp())))))
        return send(401, {error: 'Sign in first'});

      const [, group, name = ''] = path.split('/');
      if (group !== 'api') return send(404, {error: 'Not found'});

      if (req.method === 'GET') {
        if (name === 'export') {
          const table = url.searchParams.get('table') ?? '';
          if (!exportable.includes(table)) return send(404, {error: 'Not found'});
          const rows = (await query(`select * from ${table}`)).rows.map(({method, ...row}) => row);
          const cell = (v: unknown) => {
            let t = v instanceof Date ? v.toISOString() : String(v ?? '');
            if (/^[=+@]/.test(t)) t = `'${t}`; // stop spreadsheets running it as a formula
            return `"${t.replaceAll('"', '""')}"`;
          };
          res.writeHead(200, {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': `attachment; filename="${table}.csv"`,
          });
          return res.end(
            rows.length
              ? [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(cell).join(','))].join('\n')
              : '',
          );
        }
        if (name === 'dashboard') return send(200, (await query('select dashboard() as d')).rows[0].d);
        if (name === 'report')
          return send(
            200,
            (await query('select report($1,$2) as r', [url.searchParams.get('from'), url.searchParams.get('to')]))
              .rows[0].r,
          );
        if (!lists.includes(name)) return send(404, {error: 'Not found'});
        return send(200, (await query(`select * from ${name}`)).rows);
      }

      if (req.method !== 'POST' || !Object.hasOwn(actions, name)) return send(404, {error: 'Not found'});
      const body = await readJson(req);
      if (!body.request_id) return send(400, {error: 'Missing request ID'});
      const keys = ['request_id', ...actions[name].split(' ')].filter(k => body[k] !== undefined);
      const values = keys.map(k =>
        typeof body[k] === 'object' && body[k] !== null ? JSON.stringify(body[k]) : body[k],
      );
      await query(`select ${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(',')})`, values);
      send(200, {ok: true});
    } catch (error: any) {
      if (error.code === 'P0001') return send(400, {error: error.message});
      if (/^(22|23)/.test(error.code ?? '') || error.message === 'bad request' || error instanceof SyntaxError)
        return send(400, {error: 'Check the values and try again'});
      console.error(
        JSON.stringify({
          time: new Date().toISOString(),
          method: req.method,
          path: req.url?.split('?')[0],
          error: String(error.stack ?? error),
        }),
      );
      send(500, {error: 'Could not save. Try again.'});
    }
  });
}
