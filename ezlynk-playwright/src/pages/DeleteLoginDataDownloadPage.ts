import { test, type Download, type Locator } from '@playwright/test';
import { DELETE_LOGIN_DATA_DOWNLOAD as data } from '../testdata/deleteLoginDataDownload.js';
import { BalanceHistoryCsvPage } from './BalanceHistoryCsvPage.js';
import { parseZipEntries } from './CloudPidsRestrictedBulkDownloadPage.js';

type DeleteLoginDataDownloadFixtures = Parameters<
  Parameters<typeof import('../testdata/deleteLoginDataDownloadFixtures.js').test>[2]
>[0];

/**
 * Определяет файл ECU-профиля в архиве (бинарный файл модуля).
 * @param name Имя записи архива.
 * @returns true для файла ECU-профиля.
 */
function isProfileFile(name: string): boolean {
  return name.endsWith(data.archive.profileFileExtension);
}

/**
 * Определяет файл конфигурации в архиве (CSV).
 * @param name Имя записи архива.
 * @returns true для файла конфигурации.
 */
function isConfigurationFile(name: string): boolean {
  return name.endsWith(data.archive.configurationFileExtension);
}

/** Скачанный архив: файл, имена записей и число скачиваний, вызванных нажатием. */
type SavedArchive = { download: Download; fileName: string; entries: string[]; started: number };

/**
 * Страница "Login Information" техника A и полноэкранное окно "Download your data and delete login"
 * кейса AA-900046-001. Вход техником A и удаление скачанных файлов берутся из BalanceHistoryCsvPage.
 */
export class DeleteLoginDataDownloadPage extends BalanceHistoryCsvPage {
  /** Признак подписки на скачивания страницы. */
  private downloadsTracked = false;

  /**
   * Находит меню профиля пользователя в правом верхнем углу.
   * @returns Локатор заголовка меню профиля.
   */
  get userProfileToggle(): Locator {
    return this.page.locator('app-user-profile-dropdown .header').first();
  }

  /**
   * Находит пункт "Login info" меню профиля.
   * @returns Локатор пункта меню.
   */
  get loginInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: data.texts.loginInfo })
      .first();
  }

  /**
   * Находит кнопку с иконкой 3dot страницы "Login Information" (у техника A есть и меню подписки).
   * @returns Локатор кнопки.
   */
  get threeDotButton(): Locator {
    return this.page.locator('app-user-profile app-context-menu .dropdown-icon').first();
  }

  /**
   * Находит опцию "Delete login" меню 3dot.
   * @returns Локатор опции.
   */
  get deleteLoginOption(): Locator {
    return this.page
      .locator('app-context-menu-item')
      .filter({ hasText: new RegExp(`^\\s*${data.texts.deleteLogin}\\s*$`, 'u') })
      .first();
  }

  /**
   * Находит полноэкранное окно "Download your data and delete login".
   * @returns Локатор окна.
   */
  get dataModal(): Locator {
    return this.page.locator('app-modal-fullscreen .dialog-fullscreen').filter({
      has: this.page
        .locator('app-modal-title-fullscreen .title')
        .filter({ hasText: new RegExp(`^\\s*${data.texts.modalTitle}\\s*$`, 'u') }),
    });
  }

  /**
   * Находит кнопку "DOWNLOAD TECHNICIAN DATA" окна.
   * @returns Локатор кнопки.
   */
  get technicianDataButton(): Locator {
    return this.dataModal
      .locator('app-button-icon.download-button')
      .filter({ hasText: data.texts.downloadTechnicianData });
  }

  /**
   * Находит строку Cal ID кейса в таблице окна.
   * @returns Локатор строки.
   */
  get calIdRow(): Locator {
    return this.dataModal.locator('app-table-body-row').filter({ hasText: data.texts.calIdRow });
  }

  /**
   * Находит иконки скачивания в строке Cal ID кейса.
   * @returns Локатор иконок.
   */
  get calIdRowIcons(): Locator {
    return this.calIdRow.locator('app-table-body-cell.icon-table-cell');
  }

  /**
   * Находит иконку скачивания ECU-профилей в строке Cal ID (первая иконка строки).
   * @returns Локатор иконки.
   */
  get profilesIcon(): Locator {
    return this.calIdRowIcons.nth(0);
  }

  /**
   * Находит иконку скачивания конфигураций в строке Cal ID (вторая иконка строки).
   * @returns Локатор иконки.
   */
  get configurationsIcon(): Locator {
    return this.calIdRowIcons.nth(1);
  }

  /**
   * Находит поле пароля окна "Download confirmation".
   * @returns Локатор поля.
   */
  get confirmationPassword(): Locator {
    return this.page.locator('app-download-confirmation-modal input[type="password"]');
  }

  /**
   * Находит кнопку окна "Download confirmation" по тексту.
   * @param text Текст кнопки: "Confirm" или "Cancel".
   * @returns Локатор кнопки.
   */
  getConfirmationButton(text: string): Locator {
    return this.page
      .locator('app-download-confirmation-modal app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`, 'u') });
  }

  /**
   * Находит кнопку "Cancel" полноэкранного окна.
   * @returns Локатор кнопки.
   */
  get modalCancelButton(): Locator {
    return this.dataModal
      .locator('app-modal-footer-fullscreen app-button')
      .filter({ hasText: new RegExp(`^\\s*${data.texts.cancel}\\s*$`, 'u') });
  }

  /** Число скачиваний страницы с начала теста. */
  private downloadCount = 0;

  /**
   * Запоминает каждое скачивание страницы и считает их: Cleanup удалит все файлы теста.
   * @param download Скачивание страницы.
   */
  private readonly rememberDownload = (download: Download): void => {
    this.downloadCount++;
    this.downloads.push(download);
  };

  /**
   * Preconditions: вход техником A, "Login Information" через меню пользователя → "Login info",
   * отслеживание скачиваний и запросов удаления логина.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await test.step(`Дождаться загрузки портала [путь=${data.routes.loginInfo}]`, async () => {
      // До загрузки данных пользователя body держит класс global-loading, спиннер перехватывает клики.
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
      await this.userProfileToggle.waitFor({ timeout: data.pageLoadTimeoutMs });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    });
    await this.click(this.userProfileToggle);
    await this.click(this.loginInfoMenuItem);
    await test.step(`Дождаться страницы Login Information [путь=${data.routes.loginInfo}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.loginInfo), {
        timeout: data.pageLoadTimeoutMs,
      });
      await this.threeDotButton.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
    this.page.on('download', this.rememberDownload);
    this.downloadsTracked = true;
    this.trackRequests(this.page, data.deleteUserApi);
  }

  /** Шаги 1–2: 3dot → "Delete login", ожидание таблицы окна. */
  async openDataModal(): Promise<void> {
    await this.click(this.threeDotButton);
    await this.click(this.deleteLoginOption);
    await test.step(`Дождаться окна [заголовок=${data.texts.modalTitle}]`, async () => {
      await this.dataModal.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Подтверждает скачивание паролем техника A, если стенд показал окно "Download confirmation".
   */
  async confirmDownloadIfAsked(): Promise<void> {
    const asked =
      await test.step(`Дождаться окна подтверждения скачивания [мс=${data.confirmationWaitMs}]`, () =>
        this.confirmationPassword
          .waitFor({ timeout: data.confirmationWaitMs })
          .then(() => true)
          .catch(() => false));
    if (!asked) return;
    await this.fill(this.confirmationPassword, data.password, { sensitive: true });
    await this.click(this.getConfirmationButton(data.texts.confirm));
  }

  /**
   * Нажимает кнопку или иконку скачивания, дожидается архива и читает его записи.
   * @param trigger Кнопка или иконка скачивания.
   * @returns Скачанный архив, имена записей и число скачиваний после нажатия.
   */
  async saveArchive(trigger: Locator): Promise<SavedArchive> {
    const before = this.downloadCount;
    const pendingDownload = this.page.waitForEvent('download', {
      timeout: data.downloadTimeoutMs,
    });
    await this.click(trigger);
    await this.confirmDownloadIfAsked();
    const download =
      await test.step(`Дождаться скачивания архива [мс=${data.downloadTimeoutMs}]`, () =>
        pendingDownload);
    const fileName = download.suggestedFilename();
    const entries = await test.step(`Открыть скачанный архив [файл=${fileName}]`, async () => {
      const chunks: Buffer[] = [];
      const stream = await download.createReadStream();
      for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
      return parseZipEntries(Buffer.concat(chunks))
        .map((entry) => entry.name)
        .filter((name) => !name.endsWith('/'));
    });
    return { download, fileName, entries, started: this.downloadCount - before };
  }

  /**
   * Описывает скачивание выборочного архива: число файлов, расширение, Cal ID в имени.
   * @param archive Скачанный архив.
   * @returns Признаки скачивания для сравнения.
   */
  static getCalIdDownloadState(archive: SavedArchive) {
    return {
      downloads: archive.started,
      zip: archive.fileName.toLowerCase().endsWith(data.archive.extension),
      calIdInName: archive.fileName.includes(data.calId),
    };
  }

  /**
   * Cleanup: закрывает окна без удаления логина ("Cancel") и прекращает отслеживание скачиваний.
   */
  async closeDataModal(): Promise<void> {
    if (this.downloadsTracked) this.page.off('download', this.rememberDownload);
    const cancelConfirmation = this.getConfirmationButton(data.texts.cancel);
    if (await cancelConfirmation.isVisible()) await this.click(cancelConfirmation);
    if (!(await this.modalCancelButton.isVisible())) return;
    await this.click(this.modalCancelButton);
    await test.step(`Дождаться закрытия окна [заголовок=${data.texts.modalTitle}]`, () =>
      this.dataModal.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Сценарий AA-900046-001: полный архив данных техника, архив ECU-профилей и архив конфигураций
   * Cal ID F_SUPERDUTY_1112_67LCA из окна "Download your data and delete login" без удаления логина.
   * @param fixtures Подготовленная страница "Login Information" и текст ожидаемого результата 9.2.
   */
  static async checkDataDownloadWithoutDeletion({
    deleteLoginDataDownloadPage: page,
    expectedResult,
  }: DeleteLoginDataDownloadFixtures): Promise<void> {
    const { archive: layout, expected } = data;

    // Шаги 1–2: 3dot → "Delete login" → 2.1 полноэкранное окно.
    await page.openDataModal();
    await page.checkVisibility(page.dataModal, expected.modal);

    // Шаг 3: "DOWNLOAD TECHNICIAN DATA" → 3.1 один архив.
    const full = await page.saveArchive(page.technicianDataButton);
    await page.checkDeepEqual(
      { downloads: full.started, zip: full.fileName.toLowerCase().endsWith(layout.extension) },
      { downloads: 1, zip: true },
      `3.1 Скачанный архив данных техника ${full.fileName}`,
      expected.fullDownload,
    );
    // Шаг 4: открыть архив → 4.1 ECU-профили и конфигурации техника.
    await page.checkDeepEqual(
      {
        caseProfile: full.entries.some(
          (name) =>
            name.startsWith(`${layout.fullProfilesFolder}${data.profileName}/`) &&
            isProfileFile(name),
        ),
        configurations: full.entries.some(
          (name) => name.startsWith(layout.fullConfigurationsFolder) && isConfigurationFile(name),
        ),
      },
      { caseProfile: true, configurations: true },
      '4.1 ECU-профили и конфигурации в полном архиве',
      expected.fullContent,
    );

    // Шаги 5–6: строка Cal ID, иконка ECU-профилей → 6.1 архив ECU-профилей Cal ID.
    await page.waitFor(page.calIdRow);
    const profiles = await page.saveArchive(page.profilesIcon);
    await page.checkDeepEqual(
      DeleteLoginDataDownloadPage.getCalIdDownloadState(profiles),
      { downloads: 1, zip: true, calIdInName: true },
      `6.1 Скачанный архив ECU-профилей ${profiles.fileName}`,
      expected.profilesDownload,
    );
    // Шаг 7: открыть архив → 7.1 ECU-профили Cal ID, конфигураций нет.
    await page.checkDeepEqual(
      {
        caseProfile: profiles.entries.some(
          (name) => name.startsWith(`${data.profileName}/`) && isProfileFile(name),
        ),
        configurationFiles: profiles.entries.filter(isConfigurationFile),
        otherFiles: profiles.entries.filter((name) => !isProfileFile(name)),
      },
      { caseProfile: true, configurationFiles: [], otherFiles: [] },
      '7.1 Состав архива ECU-профилей Cal ID',
      expected.profilesContent,
    );

    // Шаг 8: иконка конфигураций в строке Cal ID → 8.1 архив конфигураций Cal ID.
    await page.checkVisibility(page.configurationsIcon, expected.configurationsDownload);
    const configurations = await page.saveArchive(page.configurationsIcon);
    await page.checkDeepEqual(
      DeleteLoginDataDownloadPage.getCalIdDownloadState(configurations),
      { downloads: 1, zip: true, calIdInName: true },
      `8.1 Скачанный архив конфигураций ${configurations.fileName}`,
      expected.configurationsDownload,
    );
    // Шаг 9: открыть архив → 9.1 конфигурации Cal ID, ECU-профилей нет.
    await page.checkDeepEqual(
      {
        configurations: configurations.entries.some(isConfigurationFile),
        profileFiles: configurations.entries.filter(isProfileFile),
      },
      { configurations: true, profileFiles: [] },
      '9.1 Состав архива конфигураций Cal ID',
      expected.configurationsContent,
    );
    // 9.2: удаление логина не запускается — окно открыто, страница та же, запроса удаления нет.
    await page.checkVisibility(page.dataModal, expectedResult);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.loginInfo}([?#]|$)`),
      {},
      expectedResult,
    );
    await page.checkRequestCount(page.page, data.deleteUserApi, 0, expectedResult);
  }
}
