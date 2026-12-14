import { ProfileUnshareRecipientTechnician } from '../pages/ProfileUnshareRecipientTechnician.js';
import { SharingTabUnshareRevokePage } from '../pages/SharingTabUnshareRevokePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SHARING_TAB_UNSHARE_REVOKE as data } from './sharingTabUnshareRevoke.js';

/**
 * Фикстуры кейса AA-900887-001: техник B в отдельной сессии браузера и вкладка "TECH-TO-TECH SHARING"
 * профиля "AAT-REAL ECMTCM 1" техника A после шары профиля и копий техника B.
 * Cleanup: шара профиля технику B восстанавливается с вкладки "INFO", оставшиеся копии кейса удаляются.
 */
export const test = defineTest.extend<{
  sharingTabUnshareRecipient: ProfileUnshareRecipientTechnician;
  sharingTabUnsharePage: SharingTabUnshareRevokePage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: вход {{TECH_B_EMAIL}} и портал техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharingTabUnshareRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ProfileUnshareRecipientTechnician(await context.newPage(), data);
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await cleanUpAll([() => recipient.cleanUpCopies()]);
      await context.close();
    }
  },
  /**
   * Выполняет Preconditions техника A и B и восстанавливает шару профиля после теста.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест со стартовой вкладкой "TECH-TO-TECH SHARING".
   * @param testInfo — Данные теста: номер повтора.
   */
  sharingTabUnsharePage: async ({ page, sharingTabUnshareRecipient }, use, testInfo) => {
    const unsharePage = new SharingTabUnshareRevokePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await unsharePage.prepareSharingTabCase(sharingTabUnshareRecipient);
      await use(unsharePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => unsharePage.restoreCaseShare(),
      ]);
    }
  },
});
