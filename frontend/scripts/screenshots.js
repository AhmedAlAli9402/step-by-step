// Usage: node scripts/screenshots.js  (app on :8081, backend on :8080)
// Start the web build with EXPO_PUBLIC_API_URL=http://localhost:8080 so it does not talk to production.
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  // Safety net: this script creates tasks, so never let it reach the deployed API.
  await page.route(/onrender\.com/, (route) => route.abort());
  await page.goto("http://localhost:8081");
  await page.getByText("Continue as guest").click();

  // Seed one task and score it so the chart has data.
  await page.getByText("Add task").click();
  await page.getByPlaceholder("e.g. Morning run").fill("Morning run");
  await page.getByRole("button", { name: "Add task" }).last().click();
  await page.waitForTimeout(500);

  for (const theme of ["dark", "light"]) {
    for (const tab of ["Today", "Progress", "Calendar"]) {
      await page.getByRole("tab", { name: tab }).click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `screenshots/${theme}-${tab.toLowerCase()}.png` });
    }
    if (theme === "dark") {
      await page.getByRole("tab", { name: "Progress" }).click();
      await page.getByLabel("Profile and settings").click();
      await page.getByLabel("Dark mode").click();
      await page.getByLabel("Close").last().click();
    }
  }
  await browser.close();
})();
