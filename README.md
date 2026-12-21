# Private link shortener (Flask + Realtime Database)

Only you can create or delete links. Anyone can open them.

## Firebase
1. Create a project and a Realtime Database.
2. Realtime Database > Rules: paste `database.rules.json` and publish. The server's service account bypasses rules.
3. Project settings > Service accounts > Generate new private key.

## Render
1. Push this folder to a **private** GitHub repo. Never commit the key file.
2. Render > New > Blueprint > pick the repo (or New > Web Service and copy the commands from `render.yaml`).
3. Environment variables:
   - `FIREBASE_DB_URL`: the database URL shown on the Realtime Database page.
   - `FIREBASE_SERVICE_ACCOUNT`: open the key file, copy everything, paste into the value box.
   - `ADMIN_PASSWORD`: 12 or more characters, long and random.
   - `SECRET_KEY`: the Blueprint generates it. If setting it by hand, use 32+ random characters.
4. Settings > Custom Domains to add your domain.
5. UptimeRobot: HTTP monitor on `https://your-domain/health`, every 5 minutes.

## Notes
- Login limit: 5 failures per IP per 15 minutes (resets on restart), so a strong password matters.
- The list shows the newest 100 links.
