import { test, type Locator } from '@playwright/test';
import { SHARED_CAL_ID_PROFILES_LINK as data } from '../testdata/sharedCalIdProfilesLink.js';
import { SharedWithMeTechnicianSharesPage } from './SharedWithMeTechnicianSharesPage.js';

/** Профиль из ответа списка окна "ECU PROFILES SHARED WITH ME". */
type SharedWithMeProfile = { name: string; calibrationIdentificationName: string };

/** Окно "ECU PROFILES SHARED WITH ME": тело запроса и ответ списка профилей. */
export type RecipientProfilesWindow = {
  request: { senderCompanyId?: string | number; calibrationIdentification?: { id: number } };
  countTotal: number;
  records: SharedWithMeProfile[];
};

/**
 * Техник B в отдельной сессии (AA-900844-001): "Sharing To Techs" → "SHARED WITH ME" → запись техника A
 * → ссылка "[N] profiles" записи Cal ID и окно "ECU PROFILES SHARED WITH ME".
 */
export class SharedCalIdProfilesRecipient extends SharedWithMeTechnicianSharesPage {
  /** Окно списка профилей, открытое ссылкой "[N] profiles". */
  private profilesWindowData: RecipientProfilesWindow | undefined;

  /**
   * Находит ссылку "[N] profiles" в записи Cal ID кейса.
   * @returns Локатор ссылки.
   */
  get profilesLink(): Locator {
    return this.findCalIdRow(data.calId).locator('.calid-count');
  }

  /**
   * Находит окно "ECU PROFILES SHARED WITH ME".
   * @returns Локатор содержимого окна.
   */
  get profilesWindow(): Locator {
    return this.page.locator('app-ecu-profiles-shared-with-me .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна.
   * @returns Локатор заголовка.
   */
  get windowTitle(): Locator {
    return this.profilesWindow.locator('app-modal-title .title');
  }

  /**
   * Находит значение "CAL ID" окна.
   * @returns Локатор значения.
   */
  get windowCalId(): Locator {
    return this.profilesWindow.locator('.overview__value-cal-id');
  }

  /**
   * Находит значение "SHARED BY" окна.
   * @returns Локатор имени отправителя.
   */
  get windowSender(): Locator {
    return this.profilesWindow.locator('.overview__value-company-name');
  }

  /**
   * Находит заголовок списка "ECU PROFILES (N)".
   * @returns Локатор заголовка списка.
   */
  get profilesListTitle(): Locator {
    return this.profilesWindow.locator('.shared-with-me-ecu-profiles-list__title');
  }

  /**
   * Находит названия профилей списка окна.
   * @returns Локатор названий.
   */
  get profileNames(): Locator {
    return this.profilesWindow.locator('.share-ecu-profiles-and-folders-table__name');
  }

  /**
   * Находит элементы шаринга (секции "ALREADY SHARED"/"AVAILABLE FOR SHARING" и кнопки Share/Unshare).
   * @returns Локатор элементов шаринга.
   */
  get sharingControls(): Locator {
    return this.profilesWindow.locator(
      'app-shared-by-me-ecu-profiles-list, .share-ecu-profiles-and-folders-tree__share-button',
    );
  }

  /**
   * Выполняет Preconditions техника B: вход, "Sharing To Techs" → "SHARED WITH ME" → запись техника A.
   */
  async prepareRecipient(): Promise<void> {
    await this.prepareCase();
    await this.openSharingToTechs();
    await this.openSharedWithMeList();
    await this.openSenderShares();
    await this.waitFor(this.profilesLink);
  }

  /**
   * Нажимает "[N] profiles" записи Cal ID и запоминает запрос и ответ списка окна.
   */
  async openProfilesWindow(): Promise<void> {
    // Слушатель ответа подключается до нажатия, чтобы не пропустить быстрый ответ.
    const listed = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.sharedWithMeProfiles,
      { timeout: data.loadTimeoutMs },
    );
    const [response] = await Promise.all([listed, this.click(this.profilesLink)]);
    await test.step(`Дождаться окна профилей техника B [api=${data.api.sharedWithMeProfiles}]`, async () => {
      if (!response.ok())
        throw new Error(`Список профилей окна не загрузился: HTTP ${response.status()}`);
      const body = (await response.json()) as Omit<RecipientProfilesWindow, 'request'>;
      this.profilesWindowData = {
        request: (response.request().postDataJSON() ?? {}) as RecipientProfilesWindow['request'],
        countTotal: body.countTotal,
        records: body.records ?? [],
      };
      await this.profilesWindow
        .locator('.shared-with-me-ecu-profiles-list._loaded')
        .waitFor({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Возвращает запомненное окно списка профилей.
   * @returns Запрос и ответ списка окна.
   */
  getProfilesWindow(): RecipientProfilesWindow {
    if (!this.profilesWindowData) throw new Error('Окно профилей техника B не открыто');
    return this.profilesWindowData;
  }

  /**
   * Читает названия профилей, отображаемых в окне.
   * @returns Названия без пробелов по краям, по алфавиту.
   */
  readProfileNames(): Promise<string[]> {
    return test.step(`Прочитать профили окна техника B [локатор=${this.profileNames}]`, async () =>
      (await this.profileNames.allTextContents()).map((text) => text.trim()).sort());
  }
}
