import { EcuProfileTabBarPage } from '../pages/EcuProfileTabBarPage.js';
import { EcuProfileTabBarRecipient } from '../pages/EcuProfileTabBarRecipient.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_TAB_BAR } from './ecuProfileTabBar.js';
import { readRunTag } from './runData.js';

/**
 * Фикстуры кейса AA-900329-001: техник B в отдельной сессии браузера; вход техником A, свежий
 * public-профиль кейса (копия "AAT-REAL ECMTCM public"), расшаренный технику B, полученный им
 * профиль и вкладка INFO профиля техника A до теста; удаление профиля после теста.
 */
export const test = defineTest.extend<{
  tabBarRecipient: EcuProfileTabBarRecipient;
  tabBarPage: EcuProfileTabBarPage;
}>({
  /**
   * Открывает отдельную сессию техника B и выполняет в ней вход.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с сессией техника B.
   */
  tabBarRecipient: async ({ browser }, use) => {
    const context = await browser.newContext();
    try {
      const recipient = new EcuProfileTabBarRecipient(await context.newPage());
      await recipient.logIn();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и сессия техника B.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя профиля, подготовка бывает дольше минуты.
   */
  tabBarPage: async ({ page, tabBarRecipient }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_TAB_BAR.testTimeoutMs);
    ECU_PROFILE_TAB_BAR.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const tabBarPage = new EcuProfileTabBarPage(page);
    let prepareError: unknown;
    try {
      await tabBarPage.prepareTabBarCase();
      await tabBarRecipient.prepareReceivedProfile();
      await use(tabBarPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => tabBarPage.deleteTabBarProfiles(),
      ]);
    }
  },
});
