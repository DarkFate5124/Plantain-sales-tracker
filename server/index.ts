import {pool} from './db.js';
import {createApp} from './app.js';
createApp((s, v) => pool.query(s, v), process.env.SESSION_SECRET ?? '', process.env.LOCAL !== '1').listen(
  Number(process.env.PORT ?? 3000),
  () => console.log('Server running'),
);
