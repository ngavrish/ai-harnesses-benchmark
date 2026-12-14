import { EcuProfileReplacePage } from '../pages/EcuProfileReplacePage.w3.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE } from './ecuProfileReplace.w3.js';
import { readRunTag } from './runData.js';

/**
 * Фикстура кейса AA-900511-001: вход техником A, свежие исходный профиль и профиль замены,
 * вкладка INFO исходного профиля до теста; удаление обоих профилей после теста.
 */
export const test = defineTest.extend<{ replacePage: EcuProfileReplacePage }>({
  /**
   * Выполняет Preconditions кейса и уборку созданных профилей даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена профилей.
   */
  replacePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE.testTimeoutMs);
    ECU_PROFILE_REPLACE.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const replacePage = new EcuProfileReplacePage(page);
    let prepareError: unknown;
    try {
      await replacePage.prepareReplaceCase();
      await use(replacePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replacePage.deleteCaseProfiles(),
      ]);
    }
  },
});
