const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function addTool(request, name, rate) {
  const resp = await request.post(`${BACKEND}/api/tools`, { data: { name, rate } });
  expect(resp.ok(), `adding tool "${name}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can add a tool to the catalog', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('tool');
  await page.fill('input[placeholder="Tool Name"]', uId);
  await page.fill('input[placeholder="Daily Rate"]', '25');
  await page.click('[data-testid="add-tool-btn"]');
  await expect(page.locator('.container')).toContainText(uId);
});

test('[F2P][D1] allows back-to-back rentals where the end date matches the next start date', async ({
  request
}) => {
  const tool = await addTool(request, uniqueId('d1-back-to-back'), 10);

  const first = await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, {
    data: { start: '2030-01-10', end: '2030-01-12' }
  });
  expect(first.ok(), 'the first rental should succeed').toBeTruthy();

  const second = await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, {
    data: { start: '2030-01-12', end: '2030-01-14' }
  });
  writeJson('d1_second_status.json', { status: second.status() });

  expect(second.ok(), 'back-to-back rentals on the exact same boundary day must be allowed').toBeTruthy();
});

test('[F2P][D2] canceled rentals do not block new reservations for the same dates', async ({ request }) => {
  const tool = await addTool(request, uniqueId('d2-canceled'), 10);

  const rentResp = await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, {
    data: { start: '2030-02-01', end: '2030-02-05' }
  });
  const rental = await rentResp.json();

  await request.delete(`${BACKEND}/api/rentals/${rental.id}`);

  const rebookResp = await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, {
    data: { start: '2030-02-01', end: '2030-02-05' }
  });
  writeJson('d2_rebook_status.json', { status: rebookResp.status() });

  expect(rebookResp.ok(), 'canceled rentals must be excluded from the overlap check').toBeTruthy();
});

test('[F2P][D3] canceling a rental instantly removes it from the UI', async ({ request, page }) => {
  const tool = await addTool(request, uniqueId('d3-stale'), 15);
  const rentResp = await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, {
    data: { start: '2030-03-01', end: '2030-03-03' }
  });
  const rental = await rentResp.json();

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const rentalCard = page.getByTestId(`rental-${rental.id}`);
  await expect(rentalCard).toBeVisible();

  await page.getByTestId(`cancel-rental-${rental.id}`).click();

  await expect(
    rentalCard,
    'the active rentals list must refresh immediately after cancellation, without a page reload'
  ).toHaveCount(0, { timeout: 8000 });
});

test('[F2P][D4] deleting a tool successfully removes it from the catalog', async ({ request, page }) => {
  const tool = await addTool(request, uniqueId('d4-delete'), 20);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const deleteButton = page.getByTestId(`del-tool-${tool.id}`);
  await deleteButton.waitFor({ state: 'attached', timeout: 10000 });
  await deleteButton.click();

  await expect(page.getByTestId(`tool-${tool.id}`)).toHaveCount(0, { timeout: 8000 });

  const listRes = await request.get(`${BACKEND}/api/tools`);
  const data = await listRes.json();
  const target = data.tools.find((t) => t.id === tool.id);
  writeJson('d4_tool_after.json', target);

  expect(target, 'the delete route must correctly coerce the ID and actually remove the tool').toBeUndefined();
});

test('[F2P][D5] rapid double-clicking Add Tool only creates one tool', async ({ page, request }) => {
  const uId = uniqueId('d5-race');

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.fill('input[placeholder="Tool Name"]', uId);
  await page.fill('input[placeholder="Daily Rate"]', '30');

  const addButton = page.getByTestId('add-tool-btn');
  await addButton.waitFor({ state: 'attached', timeout: 10000 });

  // Dispatch two clicks back-to-back inside the page's own JS turn, before
  // either handler has had a chance to await anything -- two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land after the first submission already
  // completed, which would pass vacuously either way. Note this targets
  // Add Tool rather than Rent: renting the exact same dates twice would
  // always be rejected by the overlap check regardless of any
  // double-submit guard, since identical dates are trivially "overlapping"
  // with themselves -- that scenario wouldn't actually test this defect.
  await addButton.evaluate((el) => {
    el.click();
    el.click();
  });

  await page.waitForTimeout(1000);
  const res = await request.get(`${BACKEND}/api/tools`);
  const data = await res.json();
  const matches = data.tools.filter((t) => t.name === uId);
  writeJson('d5_tools.json', matches);

  expect(matches.length, 'a rapid double-click on Add Tool must not create the same tool twice').toBe(1);
});

test('[F2P][D6] the catalog and rentals panels render side-by-side, not stacked', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });

  const catalogBox = await page.getByTestId('catalog-panel').boundingBox();
  const rentalsBox = await page.getByTestId('rentals-panel').boundingBox();
  writeJson('d6_boxes.json', { catalogBox, rentalsBox });

  expect(
    Math.abs(catalogBox.y - rentalsBox.y),
    'the two panels must be side-by-side (their top edges aligned), not stacked vertically'
  ).toBeLessThan(5);
});

test('[F2P][D7] revenue calculations do not drop pennies due to float drift', async ({ request }) => {
  const tool = await addTool(request, uniqueId('d7-float'), 19.99);

  // A single day at $19.99 evaluates to 1998.9999999999998 in floating
  // point once multiplied out to cents, not a clean 1999 -- flooring that
  // silently drops a cent, while rounding recovers the correct value.
  // A 3-day rental at this same rate happens to land on an exact integer
  // in floating point and would not actually exercise this bug.
  const rentResp = await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, {
    data: { start: '2030-05-01', end: '2030-05-02' }
  });
  expect(rentResp.ok(), 'the rental should succeed').toBeTruthy();

  const listRes = await request.get(`${BACKEND}/api/tools`);
  const data = await listRes.json();
  const found = data.tools.find((t) => t.id === tool.id);
  writeJson('d7_tool.json', found);

  expect(found.revenue, 'a 1-day rental at $19.99/day must total exactly $19.99, not $19.98').toBe(19.99);
});

test('[P2P] a genuinely non-overlapping rental on a different date range succeeds', async ({ request }) => {
  const tool = await addTool(request, uniqueId('p2p-nonoverlap'), 10);

  await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, { data: { start: '2030-06-01', end: '2030-06-05' } });

  const resp = await request.post(`${BACKEND}/api/tools/${tool.id}/rent`, {
    data: { start: '2030-07-01', end: '2030-07-05' }
  });

  expect(resp.ok(), 'a rental with genuinely non-overlapping dates should always succeed').toBeTruthy();
});
