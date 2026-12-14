import { ProfileUnshareRecipientTechnician } from '../pages/ProfileUnshareRecipientTechnician.w4.js';
import { ProfileUnshareRevokePage } from '../pages/ProfileUnshareRevokePage.w4.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_UNSHARE_REVOKE as data } from './profileUnshareRevoke.w4.js';

/**
 * Фикстуры кейса AA-900884-001: техник B в отдельной сессии браузера и окно "MY SHARED ECU PROFILES"
 * техника A после шары профиля и копий техника B.
 * Cleanup: шара "AAT-REAL ECMTCM 1" технику B восстанавливается, оставшиеся копии кейса удаляются.
 */
export const test = defineTest.extend<{
  profileUnshareRecipient: ProfileUnshareRecipientTechnician;
  profileUnsharePage: ProfileUnshareRevokePage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера: вход {{TECH_B_EMAIL}} и портал техника.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  profileUnshareRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new ProfileUnshareRecipientTechnician(await context.newPage());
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
   * @param use — Выполняет тест со стартовым окном "MY SHARED ECU PROFILES".
   * @param testInfo — Данные теста: номер повтора.
   */
  profileUnsharePage: async ({ page, profileUnshareRecipient }, use, testInfo) => {
    const unsharePage = new ProfileUnshareRevokePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await unsharePage.prepareUnshareCase(profileUnshareRecipient);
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
