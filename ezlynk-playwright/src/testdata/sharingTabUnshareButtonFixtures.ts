import { SharingTabUnshareButtonPage } from '../pages/SharingTabUnshareButtonPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { SHARING_TAB_UNSHARE_BUTTON as data } from './sharingTabUnshareButton.js';

/**
 * Фикстура кейса AA-900886-001: техник A входит и открывает вкладку "TECH-TO-TECH SHARING"
 * профиля "AAT-REAL ECMTCM 1"; подтверждает активную вкладку и профиль страницы (Preconditions).
 * Данные не меняются, Cleanup не требуется.
 */
export const test = defineTest.extend<{
  sharingTabUnshareButtonPage: SharingTabUnshareButtonPage;
}>({
  /**
   * Готовит вкладку "TECH-TO-TECH SHARING" профиля — стартовую страницу кейса.
   * @param fixtures — Браузерная страница техника A.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Настройки текущего теста.
   */
  sharingTabUnshareButtonPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const sharingTabUnshareButtonPage = new SharingTabUnshareButtonPage(page);
    await sharingTabUnshareButtonPage.prepareCase();
    await use(sharingTabUnshareButtonPage);
  },
});
