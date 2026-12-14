import { EcuProfileDeleteReturnPage } from '../pages/EcuProfileDeleteReturnPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_DELETE_RETURN } from './ecuProfileDeleteReturn.w6.js';

/**
 * Фикстура кейса AA-900541-001: вход техником A, своя папка parent → nested (первый профиль) и второй профиль
 * в корне DRAFT с меткой прогона до теста; удаление своей папки и оставшихся копий после.
 */
export const test = defineTest.extend<{ profilePage: EcuProfileDeleteReturnPage }>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена, подготовка дольше стандартного тайм-аута.
   */
  profilePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_DELETE_RETURN.testTimeoutMs);
    ECU_PROFILE_DELETE_RETURN.runLabel.repeat = testInfo.repeatEachIndex;
    const profilePage = new EcuProfileDeleteReturnPage(page);
    let prepareError: unknown;
    try {
      await profilePage.prepareDeleteProfiles();
      await use(profilePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => profilePage.deleteCaseData(),
      ]);
    }
  },
});
