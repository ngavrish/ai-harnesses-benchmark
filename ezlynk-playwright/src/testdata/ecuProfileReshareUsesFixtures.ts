import { EcuProfileReshareUsesPage } from '../pages/EcuProfileReshareUsesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RESHARE_USES as data } from './ecuProfileReshareUses.js';

/**
 * Фикстура кейса AA-900889-001: вкладка "SHARED BY ME" техника A с прочитанной шарой "Unrated"
 * Cal ID F_SUPERDUTY_1112_67LCA техника B.
 * Cleanup: пересоздание шары с "Add uses:" 0, если тест прервался после её удаления.
 */
export const test = defineTest.extend<{ reshareUsesPage: EcuProfileReshareUsesPage }>({
  /**
   * Выполняет Preconditions и Cleanup кейса.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой вкладкой "SHARED BY ME".
   * @param testInfo — Данные теста: таймаут и номер повтора.
   */
  reshareUsesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const reshareUsesPage = new EcuProfileReshareUsesPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await reshareUsesPage.prepareReshareCase();
      await use(reshareUsesPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => reshareUsesPage.cleanUpReshare(),
      ]);
    }
  },
});
