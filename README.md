# Plantain Manager

## On your computer
Node.js 22 and PostgreSQL 17. Copy `.env.example` to `.env`, fill it in, then:
`npm install && npm test && npm run setup && npm run build && npm run local`

## Put it online
1. **Neon:** create a project with PostgreSQL 17 in a European region. Copy the **direct** connection string (turn connection pooling off).
2. In `.env` set `DATABASE_URL` to that string, plus `OWNER_USERNAME` and `OWNER_PASSWORD` (10+ characters). Run `npm run setup` once.
3. **GitHub:** push this folder to a **private** repository. Never commit `.env`.
4. **Render:** New Web Service from that repository, European region.
   - Build: `npm install --include=dev && npm run build`
   - Start: `npm start`
   - Environment: `DATABASE_URL`, `SESSION_SECRET` (32+ random characters), `NODE_VERSION=22`. Do not set `LOCAL`.
5. On her phone open the https address. Android Chrome: menu, Add to Home screen. iPhone Safari: Share, Add to Home Screen.

## Backups
In GitHub add the Actions secrets `DATABASE_URL` and `BACKUP_PASSWORD` (keep a copy of the password somewhere safe).
Run "Daily backup" once from the Actions tab. Download a copy to your computer every week.

## Restore (practise on a new empty database first)
    openssl enc -d -aes-256-cbc -pbkdf2 -in db.dump.enc -out db.dump
    pg_restore --no-owner -d "NEW_DATABASE_URL" db.dump
