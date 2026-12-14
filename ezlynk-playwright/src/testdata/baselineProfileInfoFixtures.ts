import { BaselineProfileInfoPage } from '../pages/BaselineProfileInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { BASELINE_PROFILE_CREATION as creation } from './baselineProfileCreation.js';

/**
 * Фикстура кейса AA-901178-001: вход администратором, запись описания машин и имени первого профиля
 * со страницы Cal ID, открытие профиля. Cleanup не требуется: тест только читает данные стенда.
 */
export const test = defineTest.extend<{
  baselineProfileInfoPage: BaselineProfileInfoPage;
}>({
  /**
   * Готовит открытую страницу первого Baseline-профиля Cal ID.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  baselineProfileInfoPage: async ({ page, browser }, use, info) => {
    // Вход на медленном стенде с повторами занимает больше стандартного тайм-аута.
    info.setTimeout(creation.testTimeoutMs);
    const profilePage = new BaselineProfileInfoPage(page, browser);
    await profilePage.prepareCase();
    await use(profilePage);
  },
});
