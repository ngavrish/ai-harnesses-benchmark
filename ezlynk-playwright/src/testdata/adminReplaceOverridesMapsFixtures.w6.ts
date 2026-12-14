import { AdminReplaceOverridesAdmin } from '../pages/AdminReplaceOverridesAdmin.w6.js';
import { AdminReplaceOverridesMapsPage } from '../pages/AdminReplaceOverridesMapsPage.w6.js';
import { ReplaceOverridesTechnician } from '../pages/ReplaceOverridesTechnician.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { ADMIN_REPLACE_OVERRIDES_MAPS as data } from './adminReplaceOverridesMaps.w6.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901193-001. Preconditions: администратор (отдельный контекст) создаёт свою default
 * ECM-конфигурацию config_1 из CSV общей конфигурации и перепривязывает к ней Cal ID R672350BTR; техник A
 * создаёт profile_1, его обычную копию и шару технику B (отдельный контекст); снимаются наборы мап до
 * замены; стартовая страница администратора — страница config_1.
 * Cleanup: закрыть ECU Editor, удалить профили техника A по id через UI, вернуть Cal ID общей
 * конфигурации, удалить свою конфигурацию этого прогона.
 */
export const test = defineTest.extend<{
  adminReplaceOverridesMapsPage: AdminReplaceOverridesMapsPage;
}>({
  /**
   * Готовит данные кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста и браузер.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте: срок теста.
   */
  adminReplaceOverridesMapsPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const adminContext = await browser.newContext({ acceptDownloads: true });
    const recipientContext = await browser.newContext();
    const admin = new AdminReplaceOverridesAdmin(await adminContext.newPage(), browser);
    const recipient = new ReplaceOverridesTechnician(
      await recipientContext.newPage(),
      data.accounts.techB,
    );
    const casePage = new AdminReplaceOverridesMapsPage(page, admin, recipient);
    let prepareError: unknown;
    try {
      await casePage.logIn();
      await admin.logIn();
      await admin.saveSourceFiles();
      await admin.createOwnConfiguration();
      await casePage.saveBinFile();
      await casePage.createProfile();
      await casePage.createCopy();
      await casePage.submitShare();
      await recipient.logIn();
      await casePage.findShare();
      await casePage.recordMapsBefore();
      await admin.openOwnConfiguration();
      await use(casePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => recipient.closeEditor(),
        () => casePage.cleanUp(),
        async () => {
          await admin.restoreCalIdLink();
          await admin.deleteOwnConfiguration();
        },
        () => recipientContext.close(),
        () => adminContext.close(),
      ]);
    }
  },
});
