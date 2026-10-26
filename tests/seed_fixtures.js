#!/usr/bin/env node
/* eslint-disable no-console */

const http = require('http');
const fs = require('fs');
const path = require('path');

const FIXTURE_OUT = '/logs/verifier/fixture.json';
const BACKEND_PORT = process.env.BACKEND_PORT || 5000;
const BACKEND_HOST = 'localhost';

function postJson(pathName, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request(
      {
        host: BACKEND_HOST,
        port: BACKEND_PORT,
        path: pathName,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data)
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`POST ${pathName} failed: ${res.statusCode} ${raw}`));
            return;
          }
          try {
            resolve(JSON.parse(raw));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function main() {
  // ToolShare has no separate "person" entity -- tools are the only
  // top-level resource. Seed one baseline tool so tests that just need
  // *a* tool to exist don't each have to create their own from scratch.
  const baselineTool = await postJson('/api/tools', { name: 'Baseline Tool', rate: 1 });

  const fixture = { tools: [baselineTool] };

  fs.mkdirSync(path.dirname(FIXTURE_OUT), { recursive: true });
  fs.writeFileSync(FIXTURE_OUT, JSON.stringify(fixture, null, 2));

  console.log(`fixture written to ${FIXTURE_OUT}: ${JSON.stringify(fixture)}`);
  console.log('SEED_OK');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('SEED_FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  });
