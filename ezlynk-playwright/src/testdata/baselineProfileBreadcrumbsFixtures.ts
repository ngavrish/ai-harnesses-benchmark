import { BaselineProfileBreadcrumbsPage } from '../pages/BaselineProfileBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901177-001: вход администратором, файл техника A, создание и открытие профиля
 * "AA-901177 <метка прогона>" до теста; удаление этого профиля (Cleanup) после теста, даже при ошибке.
 */
export const test = defineTest.extend<{
  baselineProfileBreadcrumbsPage: BaselineProfileBreadcrumbsPage;
}>({
  /**
   * Готовит страницу Baseline-профиля и после теста удаляет профиль прогона.
   * @param fixtures — Браузерная страница теста и браузер для контекста техника.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  baselineProfileBreadcrumbsPage: async ({ page, browser }, use, info) => {
    // Вход двух ролей, скачивание файлов и мастер на медленном стенде занимают больше 90 с.
    info.setTimeout(creation.testTimeoutMs);
    const profilePage = new BaselineProfileBreadcrumbsPage(page, browser);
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
        () => profilePage.deleteCaseProfiles(),
      ]);
    }
  },
});
