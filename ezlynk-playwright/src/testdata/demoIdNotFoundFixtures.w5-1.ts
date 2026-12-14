import { DemoIdNotFoundPage } from '../pages/DemoIdNotFoundPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_ID_NOT_FOUND as data } from './demoIdNotFound.w5.js';

/** Подготовленная сессия кейса AA-900458-001. */
type DemoIdNotFoundSession = {
  /** Техник A с открытым в ECU Editor demo ECU-профилем (стартовая страница кейса). */
  demoPage: DemoIdNotFoundPage;
  /** Id тестовой подпапки прогона в корне Cal ID на вкладке PUBLIC. */
  folderId: number;
};

/**
 * Фикстура кейса AA-900458-001: вход техником A, тестовая подпапка с меткой прогона и demo ECU-профиль,
 * открытый в ECU Editor; после теста (Cleanup) ECU Editor закрывается, а своя подпапка удаляется
 * даже при ошибке. Demo-профиль стенд удаляет сам через 48 часов.
 */
export const test = defineTest.extend<{ demoIdNotFoundSession: DemoIdNotFoundSession }>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Страница техника.
   * @param use — Выполняет тест с подготовленной сессией.
   * @param testInfo — Данные теста для увеличения таймаута на подготовку.
   */
  demoIdNotFoundSession: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const demoPage = new DemoIdNotFoundPage(page);
    let folderId: number | undefined;
    let prepareError: unknown;
    try {
      await demoPage.logIn();
      folderId = await demoPage.createCaseFolder();
      await demoPage.createDemoProfile();
      await use({ demoPage, folderId });
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoPage.closeEditor(),
        async () => {
          if (folderId !== undefined) await demoPage.deleteCaseFolder(folderId);
        },
      ]);
    }
  },
});
