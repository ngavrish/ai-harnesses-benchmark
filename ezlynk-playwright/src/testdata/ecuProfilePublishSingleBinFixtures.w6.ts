import { EcuProfilePublishSingleBinPage } from '../pages/EcuProfilePublishSingleBinPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLISH_SINGLE_BIN as data } from './ecuProfilePublishSingleBin.w6.js';

/**
 * Фикстура кейса AA-900469-001: Preconditions до теста (вход техником A, скачанный R672350BCA.bin, draft-профиль
 * только с ECM-файлом, открытый корень Cal ID на DRAFT) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ publishSingleBinPage: EcuProfilePublishSingleBinPage }>({
  /**
   * Готовит draft-профиль; после теста возвращает его в черновики, удаляет профиль и скачанный файл.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в имени профиля.
   */
  publishSingleBinPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const publishSingleBinPage = new EcuProfilePublishSingleBinPage(page);
    let prepareError: unknown;
    try {
      await publishSingleBinPage.preparePublishSingleBinCase();
      await use(publishSingleBinPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publishSingleBinPage.cleanUpPublishSingleBinCase(),
      ]);
    }
  },
});
