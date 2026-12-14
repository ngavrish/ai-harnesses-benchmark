import { EcuProfileCopySourcePage } from '../pages/EcuProfileCopySourcePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_COPY_SOURCE } from './ecuProfileCopySource.js';

/**
 * Фикстура кейса AA-900296-001: вход техником A, черновые копии из ECU Editor, удаление
 * промежуточного профиля и папка Cal ID на вкладке DRAFT до теста; удаление всех черновиков
 * кейса через 3dot → "Delete" после теста.
 */
export const test = defineTest.extend<{ copySourcePage: EcuProfileCopySourcePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: создание и удаление копий бывает дольше минуты.
   */
  copySourcePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_COPY_SOURCE.testTimeoutMs);
    const copySourcePage = new EcuProfileCopySourcePage(page);
    let prepareError: unknown;
    try {
      await copySourcePage.prepareCopySourceCase();
      await use(copySourcePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => copySourcePage.deleteCaseDrafts(),
      ]);
    }
  },
});
