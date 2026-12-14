import { BaselineProfileRenamePage } from '../pages/BaselineProfileRenamePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { BASELINE_PROFILE_RENAME as data } from './baselineProfileRename.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901180-001: вход администратором, файл техника A, создание и открытие профиля
 * "AA-901180 <метка прогона>" до теста; удаление профиля прогона под исходным и новым именем
 * (Cleanup) после теста, даже при ошибке.
 */
export const test = defineTest.extend<{
  baselineProfileRenamePage: BaselineProfileRenamePage;
}>({
  /**
   * Готовит страницу Baseline-профиля и после теста удаляет профили прогона.
   * @param fixtures — Браузерная страница теста и браузер для контекста техника.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  baselineProfileRenamePage: async ({ page, browser }, use, info) => {
    // Вход двух ролей, скачивание файлов и мастер на медленном стенде занимают больше 90 с.
    info.setTimeout(creation.testTimeoutMs);
    const profilePage = new BaselineProfileRenamePage(page, browser);
    const renamedPage = new BaselineProfileRenamePage(page, browser, data.renamedName);
    let prepareError: unknown;
    try {
      await profilePage.prepareCase();
      await use(profilePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => renamedPage.deleteCaseProfiles(),
        () => profilePage.deleteCaseProfiles(),
      ]);
    }
  },
});
