import { ExtendedConfigCreationPage } from '../pages/ExtendedConfigCreationPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { EXTENDED_CONFIG_CREATION as data } from './extendedConfigCreation.w8.js';

/**
 * Фикстура кейса AA-900654-001: до теста (Preconditions) входит техником A и открывает "Configurations";
 * после теста (Cleanup) удаляет созданные кейсом Extended-конфигурации (3dot → "Delete" → подтверждение).
 */
export const test = defineTest.extend<{
  extendedConfigCreationPage: ExtendedConfigCreationPage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён.
   */
  extendedConfigCreationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const creationPage = new ExtendedConfigCreationPage(page, attempt);
    let caseError: unknown;
    try {
      await creationPage.prepareCase();
      await use(creationPage);
    } catch (error) {
      caseError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (caseError) throw caseError;
        },
        () => creationPage.deleteCaseConfigs(),
      ]);
    }
  },
});
