const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const newman = require('newman');

const REPORTS_DIR = path.join(__dirname, '../reports');
fs.mkdirSync(REPORTS_DIR, { recursive: true });

async function waitForServer(url, retries = 20) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Mock Dataverse & ERP server did not start in time.');
}

async function run() {
  const serverProc = spawn('node', [path.join(__dirname, '../mock-services/dataverse-erp-server.js')], {
    stdio: 'inherit',
  });

  try {
    await waitForServer('http://localhost:3651/health');
    console.log('Running Newman API & Integration Suite...');

    await new Promise((resolve, reject) => {
      newman.run(
        {
          collection: require('../postman/dataverse-integration.postman_collection.json'),
          environment: require('../postman/environments/local.postman_environment.json'),
          reporters: ['cli', 'htmlextra', 'json'],
          reporter: {
            htmlextra: {
              export: path.join(REPORTS_DIR, 'newman-report.html'),
              title: 'Dataverse Web API & ERP Integration Report',
            },
            json: {
              export: path.join(REPORTS_DIR, 'newman-summary.json'),
            },
          },
        },
        (err, summary) => {
          if (err) return reject(err);
          if (summary.run.failures && summary.run.failures.length > 0) {
            return reject(new Error(`${summary.run.failures.length} test assertion(s) failed.`));
          }
          resolve();
        }
      );
    });

    console.log('\nAll API & Integration tests passed! Report saved to reports/newman-report.html');
  } finally {
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
