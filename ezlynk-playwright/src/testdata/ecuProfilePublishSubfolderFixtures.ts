import { EcuProfilePublishSubfolderPage } from '../pages/EcuProfilePublishSubfolderPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_PUBLISH_SUBFOLDER as data } from './ecuProfilePublishSubfolder.js';

/**
 * Фикстура кейса AA-900470-001: Preconditions до теста (вход техником A, скачанные ECM/TCM-файлы, PUBLIC-подпапка,
 * Draft-подпапка с ECM+TCM draft-профилем) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ publishSubfolderPage: EcuProfilePublishSubfolderPage }>({
  /**
   * Готовит профиль и подпапки; после теста возвращает профиль в Draft и удаляет свои данные и файлы.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в именах профиля и папок.
   */
  publishSubfolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.repeat = testInfo.repeatEachIndex;
    const publishSubfolderPage = new EcuProfilePublishSubfolderPage(page);
    let prepareError: unknown;
    try {
      await publishSubfolderPage.preparePublishSubfolderCase();
      await use(publishSubfolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => publishSubfolderPage.cleanUpPublishSubfolderCase(),
      ]);
    }
  },
});
