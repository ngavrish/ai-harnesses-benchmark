import { DemoRestartDisclaimerPage } from '../pages/DemoRestartDisclaimerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_LINK_DISCLAIMER as demo } from './demoLinkDisclaimer.js';
import { DEMO_RESTART_DISCLAIMER as data } from './demoRestartDisclaimer.js';

/**
 * Фикстура кейса AA-900752-001: отдельный браузер с постоянным профилем пользователя (его можно закрыть
 * полностью и открыть снова), вход техником A, demo-профиль создан визардом "View demo", его адрес и время
 * создания записаны, дисклеймер создания закрыт "Cancel"; после теста (Cleanup) дисклеймер закрывается
 * кнопкой "Cancel", браузеры кейса закрываются.
 */
export const test = defineTest.extend<{
  demoRestartDisclaimerPage: DemoRestartDisclaimerPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Playwright: тип браузера для запуска с профилем пользователя.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: каталог профиля и увеличенный тайм-аут.
   */
  demoRestartDisclaimerPage: async ({ playwright }, use, testInfo) => {
    testInfo.setTimeout(demo.testTimeoutMs);
    const demoRestartDisclaimerPage = await DemoRestartDisclaimerPage.launchBrowser({
      browserType: playwright.chromium,
      profileDir: testInfo.outputPath(data.profileDirName),
    });
    let prepareError: unknown;
    try {
      await demoRestartDisclaimerPage.prepareCase();
      await use(demoRestartDisclaimerPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoRestartDisclaimerPage.cleanUpBrowsers(),
      ]);
    }
  },
});
