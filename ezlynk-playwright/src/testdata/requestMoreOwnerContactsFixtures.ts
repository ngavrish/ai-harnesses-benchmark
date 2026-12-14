import { RequestMoreOwnerContactsPage } from '../pages/RequestMoreOwnerContactsPage.js';
import {
  RequestMoreOwnerProfilePage,
  RequestMoreOwnerTechnician,
} from '../pages/RequestMoreOwnerTechnician.js';
import { RequestMorePhoneOwnerPage } from '../pages/RequestMorePhoneOwnerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { REQUEST_MORE_OWNER_CONTACTS as data } from './requestMoreOwnerContacts.js';

/**
 * Выполняет этап Preconditions или Cleanup; ошибка получает название этапа (по хвосту отчёта гейта
 * иначе не понять, какой этап упал).
 * @param name Название этапа.
 * @param operation Асинхронная операция этапа.
 * @returns Функция, выполняющая этап.
 */
function runNamedStage(name: string, operation: () => Promise<unknown>): () => Promise<void> {
  return async () => {
    try {
      await operation();
    } catch (error) {
      throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
  };
}

/** Владелец без телефона: логин и профиль в одной отдельной сессии браузера. */
type PhonelessOwner = {
  technician: RequestMoreOwnerTechnician;
  profilePage: RequestMoreOwnerProfilePage;
};

/**
 * Фикстуры кейса AA-900357-001: владелец без телефона и техник B в отдельных сессиях браузера,
 * техник A на стартовой вкладке "TECH-TO-TECH SHARING (0)" профиля "AAT-REAL B rated".
 * Cleanup: окно закрывается, скачанный файл удаляется; владелец удаляет шару технику A и профиль;
 * техник B получает обратно пустой "Contact phone".
 */
export const test = defineTest.extend<{
  requestMorePhonelessOwner: PhonelessOwner;
  requestMorePhoneOwner: RequestMorePhoneOwnerPage;
  requestMoreOwnerContactsPage: RequestMoreOwnerContactsPage;
}>({
  /**
   * Готовит владельца без телефона: подтверждённый логин с аккаунтом техника "AA-900357 tech".
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным владельцем.
   * @param testInfo — Данные теста: таймаут и номер повтора.
   */
  requestMorePhonelessOwner: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const page = await context.newPage();
    const technician = new RequestMoreOwnerTechnician(page);
    const profilePage = new RequestMoreOwnerProfilePage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await runNamedStage('Preconditions владельца: регистрация', () =>
        technician.prepareRecipient(),
      )();
      await use({ technician, profilePage });
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        runNamedStage('Cleanup владельца: шара и профиль', () => profilePage.cleanUpOwnerCase()),
        runNamedStage('Cleanup владельца: письма подтверждения', () => technician.cleanCase()),
        () => context.close(),
      ]);
    }
  },
  /**
   * Готовит техника B: телефон в "Contact phone" и значения OVERVIEW, записанные перед шагом 1.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   */
  requestMorePhoneOwner: async ({ browser }, use) => {
    const context = await browser.newContext();
    const phoneOwner = new RequestMorePhoneOwnerPage(await context.newPage());
    let failure: unknown;
    try {
      await runNamedStage('Preconditions техника B: OVERVIEW и Contact phone', () =>
        phoneOwner.preparePhoneOwner(),
      )();
      await use(phoneOwner);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        runNamedStage('Cleanup техника B: Contact phone', () => phoneOwner.restoreContactPhone()),
        () => context.close(),
      ]);
    }
  },
  /**
   * Выполняет Preconditions техника A и владельца без телефона и Cleanup техника A.
   * @param fixtures — Страница теста, владелец без телефона и техник B.
   * @param use — Выполняет тест со стартовой вкладкой техника A.
   */
  requestMoreOwnerContactsPage: async (
    { page, requestMorePhonelessOwner: owner, requestMorePhoneOwner: phoneOwner },
    use,
  ) => {
    const contactsPage = new RequestMoreOwnerContactsPage(page);
    let failure: unknown;
    try {
      await runNamedStage('Preconditions техника A и профиля владельца', () =>
        prepareContactsPage(contactsPage, owner, phoneOwner),
      )();
      await use(contactsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        runNamedStage('Cleanup техника A: окно REQUEST MORE', () =>
          contactsPage.closeRequestMoreWindow(),
        ),
        runNamedStage('Cleanup техника A: скачанный файл', () =>
          contactsPage.deleteDownloadedFiles(),
        ),
      ]);
    }
  },
});

/**
 * Preconditions техника A: вход, F1112C67E.bin, профиль и шара владельца без телефона, стартовая вкладка.
 * @param contactsPage Страница техника A.
 * @param owner Владелец без телефона.
 * @param phoneOwner Техник B с записанными значениями OVERVIEW.
 */
async function prepareContactsPage(
  contactsPage: RequestMoreOwnerContactsPage,
  owner: PhonelessOwner,
  phoneOwner: RequestMorePhoneOwnerPage,
): Promise<void> {
  await contactsPage.logIn();
  const ecmFile = await contactsPage.fetchEcmFile();
  await owner.profilePage.createOwnerProfile(ecmFile);
  await owner.profilePage.submitOwnerProfileShare();
  contactsPage.rememberCaseData({
    phoneOwnerOverview: phoneOwner.getOverview(),
    phoneOwnerProfileId: await contactsPage.waitForProfileId(data.phoneOwnerProfile),
    ownerEmail: owner.technician.email,
    ownerProfileId: await contactsPage.waitForProfileId(data.ownerProfileName),
  });
  await contactsPage.openSharingTab(contactsPage.getCaseData().phoneOwnerProfileId);
}
