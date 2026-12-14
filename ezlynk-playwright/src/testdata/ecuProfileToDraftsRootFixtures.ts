import { EcuProfileToDraftsRootPage } from '../pages/EcuProfileToDraftsRootPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_ROOT as data } from './ecuProfileToDraftsRoot.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900472-001: Preconditions до теста (вход техником A, своя PUBLIC-подпапка с нерасшаренным
 * public-профилем, открытая таблица подпапки) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{ toDraftsRootPage: EcuProfileToDraftsRootPage }>({
  /**
   * Готовит подпапку и public-профиль; после теста публикует профиль обратно и удаляет профиль и подпапку.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в именах профиля и подпапки.
   */
  toDraftsRootPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const toDraftsRootPage = new EcuProfileToDraftsRootPage(page);
    let prepareError: unknown;
    try {
      await toDraftsRootPage.prepareToDraftsRootCase();
      await use(toDraftsRootPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => toDraftsRootPage.cleanUpToDraftsRootCase(),
      ]);
    }
  },
});
