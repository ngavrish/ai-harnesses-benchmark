import { loadUiConfig } from './src/config/ui.js';
import { allureLinks } from './src/reporting/traceability.js';
import { defineConfig } from '@playwright/test';
import { loadConfig, validateLiveProject } from './src/config.js';

const config = loadConfig();
const ui = loadUiConfig();
// Web-тесты кейсов: regression — отобранные зелёные (идут в CI), WIP — остальные, в работе.
const WEB_SPECS = /[\\/]web[\\/](regression|WIP)[\\/][^\\/]+\.spec\.ts$/;
if (process.env.RUN_LIVE_TESTS === 'true') {
  validateLiveProject(config, process.env.TEST_PROJECT);
}

export default defineConfig({
  testDir: './tests',
  timeout: ui.testTimeoutMs,
  expect: { timeout: ui.expectTimeoutMs },
  fullyParallel: true,
  workers: config.testWorkers,
  retries: config.testRetries,
  reporter: [
    ['line'],
    // Playwright API step titles include Locator.fill() values and request bodies.
    // Do not serialize those steps when credentials can be present.
    [
      'allure-playwright',
      { resultsDir: config.allureResultsDir, detail: false, links: allureLinks },
    ],
    ['./src/reporting/CaseResultsReporter.ts'],
    // CI (ci/bench.sh) задаёт путь JUnit; флаг --reporter не используется, иначе он отключает Allure.
    ...(process.env.PLAYWRIGHT_JUNIT_OUTPUT_NAME ? [['junit'] as [string]] : []),
  ],
  use: {
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // Проверка доступности стенда перед web-тестами. В полном прогоне (BENCH_EXCLUSIVE=1) её
      // teardown — тесты @exclusive; при запуске отдельных тестов "Maintenance mode" не включается.
      name: 'stand',
      testMatch: '**/web/regression/stand.setup.ts',
      ...(process.env.BENCH_EXCLUSIVE === '1' ? { teardown: 'web-exclusive' } : {}),
      outputDir: 'artifacts/test-output/stand',
    },
    {
      // Тесты одного общего ресурса стенда (очередь архивов, засеянные профили и шары техников A/B):
      // идут в том же прогоне параллельно с остальными, но друг за другом. Проект стоит перед web:
      // диспетчер берёт группы тестов по порядку, иначе очередь web займёт все 4 воркера до конца.
      name: 'web-serial',
      retries: ui.testRetries,
      testMatch: WEB_SPECS,
      grep: /@serial/,
      grepInvert: /@exclusive/,
      workers: 1,
      dependencies: ['stand'],
      outputDir: 'artifacts/test-output/web-serial',
    },
    {
      name: 'web',
      retries: ui.testRetries,
      testMatch: ['**/auth-ci/web.spec.ts', WEB_SPECS],
      grepInvert: /@serial|@exclusive/,
      dependencies: ['stand'],
      outputDir: 'artifacts/test-output/web',
    },
    {
      // Тесты, которые включают "Maintenance mode" или снимают засеянные шары техника A технику B: на это время
      // стенд или шары недоступны остальным тестам, поэтому они идут в том же прогоне, но после web и web-serial (teardown проекта stand
      // запускается и тогда, когда в них есть падения).
      name: 'web-exclusive',
      retries: ui.testRetries,
      testMatch: WEB_SPECS,
      grep: /@exclusive/,
      workers: 1,
      outputDir: 'artifacts/test-output/web-exclusive',
    },
    { name: 'api', testMatch: '**/api/*.spec.ts', outputDir: 'artifacts/test-output/api' },
    { name: 'mobile', testMatch: '**/mobile/*.spec.ts', outputDir: 'artifacts/test-output/mobile' },
    {
      name: 'umbrella',
      testMatch: '**/umbrella/*.spec.ts',
      outputDir: 'artifacts/test-output/umbrella',
    },
  ],
});
