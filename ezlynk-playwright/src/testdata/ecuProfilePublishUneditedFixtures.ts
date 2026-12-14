import { EcuProfilePublishUneditedPage } from '../pages/EcuProfilePublishUneditedPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLISH_UNEDITED as data } from './ecuProfilePublishUnedited.js';

/**
 * Фикстура кейса AA-900764-001: Preconditions до теста (вход техником A, скачанный F1112C67E.bin, draft-профиль
 * через "+ New", открытый корень Cal ID на DRAFT) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ publishUneditedPage: EcuProfilePublishUneditedPage }>({
  /**
   * Готовит draft-профиль; после теста удаляет профиль прогона и скачанные файлы.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в имени профиля.
   */
  publishUneditedPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const publishUneditedPage = new EcuProfilePublishUneditedPage(page);
    let prepareError: unknown;
    try {
      await publishUneditedPage.preparePublishUneditedCase();
      await use(publishUneditedPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publishUneditedPage.cleanUpPublishUneditedCase(),
      ]);
    }
  },
});
