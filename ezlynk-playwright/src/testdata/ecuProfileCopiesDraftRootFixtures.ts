import { EcuProfileCopiesDraftRootPage } from '../pages/EcuProfileCopiesDraftRootPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPIES_DRAFT_ROOT } from './ecuProfileCopiesDraftRoot.js';

/**
 * Фикстура кейса AA-900480-001: вход техником A, уборка остатков кейса, создание draft-источника
 * и корень Cal ID на вкладке PUBLIC до теста; удаление копий и draft-источника из DRAFT после теста.
 */
export const test = defineTest.extend<{ copiesDraftRootPage: EcuProfileCopiesDraftRootPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: три копирования и удаления бывают дольше нескольких минут.
   */
  copiesDraftRootPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_COPIES_DRAFT_ROOT.testTimeoutMs);
    const copiesDraftRootPage = new EcuProfileCopiesDraftRootPage(page);
    let prepareError: unknown;
    try {
      await copiesDraftRootPage.prepareCopiesDraftRootCase();
      await use(copiesDraftRootPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copiesDraftRootPage.deleteCaseProfiles(),
      ]);
    }
  },
});
