import { EcuProfileToDraftsSubfolderPage } from '../pages/EcuProfileToDraftsSubfolderPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_SUBFOLDER as data } from './ecuProfileToDraftsSubfolder.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900473-001: Preconditions до теста (вход техником A, своя PUBLIC-подпапка с нерасшаренным
 * public-профилем, своя Draft-подпапка Cal ID, открытая таблица PUBLIC-подпапки) и Cleanup после теста,
 * в том числе после ошибки.
 */
export const test = defineTest.extend<{ toDraftsSubfolderPage: EcuProfileToDraftsSubfolderPage }>({
  /**
   * Готовит подпапки и public-профиль; после теста публикует профиль обратно и удаляет профиль и обе подпапки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в именах профиля и подпапок.
   */
  toDraftsSubfolderPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const toDraftsSubfolderPage = new EcuProfileToDraftsSubfolderPage(page);
    let prepareError: unknown;
    try {
      await toDraftsSubfolderPage.prepareToDraftsSubfolderCase();
      await use(toDraftsSubfolderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => toDraftsSubfolderPage.cleanUpToDraftsSubfolderCase(),
      ]);
    }
  },
});
