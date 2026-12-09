require('dotenv').config();
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.BASE_URL || 'http://localhost:3651';
const CLIENT_ID = process.env.OAUTH_CLIENT_ID || 'd365-qa-client-id';
const CLIENT_SECRET = process.env.OAUTH_CLIENT_SECRET || 'd365-qa-super-secret';

async function seedData() {
  const tokenRes = await fetch(`${BASE_URL}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    }),
  });
  if (!tokenRes.ok) throw new Error(`OAuth failed: HTTP ${tokenRes.status}`);
  const { access_token } = await tokenRes.json();

  const payloads = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../test-data/seed-payloads.json'), 'utf8')
  );

  for (const acc of payloads.accounts) {
    const res = await fetch(`${BASE_URL}/api/data/v9.2/accounts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(acc),
    });
    const created = await res.json();
    console.log(`[SEEDED] Account "${created.name}" -> ID: ${created.accountid}`);
  }
}

seedData().catch((err) => {
  console.error('[SEED FAILED]', err.message);
  process.exit(1);
});
