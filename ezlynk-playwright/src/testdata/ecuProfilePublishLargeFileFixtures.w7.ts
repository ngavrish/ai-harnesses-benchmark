import { EcuProfilePublishLargeFilePage } from '../pages/EcuProfilePublishLargeFilePage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLISH_LARGE_FILE as data } from './ecuProfilePublishLargeFile.w7.js';

/**
 * Фикстура кейса AA-900765-001: Preconditions до теста (вход техником A, скачанный R672350BCA.bin, открытый
 * корень Cal ID R672350BCA на вкладке DRAFT) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ publishLargeFilePage: EcuProfilePublishLargeFilePage }>({
  /**
   * Готовит стартовую страницу кейса; после теста удаляет профиль прогона и скачанные файлы.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в имени профиля.
   */
  publishLargeFilePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const publishLargeFilePage = new EcuProfilePublishLargeFilePage(page);
    let prepareError: unknown;
    try {
      await publishLargeFilePage.preparePublishLargeFileCase();
      await use(publishLargeFilePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publishLargeFilePage.cleanUpPublishLargeFileCase(),
      ]);
    }
  },
});
