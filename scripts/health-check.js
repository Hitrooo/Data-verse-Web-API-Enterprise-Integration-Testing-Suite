require('dotenv').config();

const BASE_URL = process.env.BASE_URL || 'http://localhost:3651';

async function checkHealth() {
  try {
    const res = await fetch(`${BASE_URL}/health`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    console.log(`[HEALTH CHECK PASSED] ${BASE_URL}/health ->`, data);
    process.exit(0);
  } catch (err) {
    console.error(`[HEALTH CHECK FAILED] ${BASE_URL}/health ->`, err.message);
    process.exit(1);
  }
}

checkHealth();
