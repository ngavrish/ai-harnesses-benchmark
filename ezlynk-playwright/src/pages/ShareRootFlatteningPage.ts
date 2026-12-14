import { expect, test, type Locator, type Page } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARE_ROOT_FLATTENING as data } from '../testdata/shareRootFlattening.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.js';
import { ShareRootFlatteningCopyCreator } from './ShareRootFlatteningCopyCreator.js';

type RootFlatteningFixtures = Parameters<
  Parameters<typeof import('../testdata/shareRootFlatteningFixtures.js').test>[2]
>[0];

/** Ответ POST /api/ecuProfileSharing/uses: рейт-теги выбранных профилей. */
type UsesList = {
  items?: { ecuProfileRate?: { name?: string }; ecuProfileCount?: number }[];
};

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/** Класс неотмеченной строки дерева шага "3. SELECT PROFILES". */
const UNCHECKED_CLASS = /^(?!.*(^|\s)_checked(\s|$)).*$/;

/** Класс кнопки app-button в активном состоянии. */
const ENABLED_CLASS = /^(?!.*(^|\s)disabled(\s|$)).*$/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Формирует текст счётчика профилей рейт-тега шага "4. ADD USES".
 * @param count Число профилей.
 * @returns "1 profile" или "N profiles".
 */
function formatProfileCount(count: number): string {
  return `${count} ${count === 1 ? 'profile' : 'profiles'}`;
}

/**
 * Корневая папка Cal ID F_SUPERDUTY_1112_67LCA техника A на вкладке PUBLIC, меню 3dot строки профиля корня
 * и визард "NEW SHARE"; Preconditions — своя public-копия в корне и своя папка с public-копией,
 * Cleanup — "Delete shares" получателю и удаление своих папки и копий.
 */
export class ShareRootFlatteningPage extends EcuProfileNewSharePage {
  /** Копии профилей стенда в той же сессии техника A. */
  readonly creator: ShareRootFlatteningCopyCreator;

  /** Идентификатор public-копии в корне Cal ID, созданной в Preconditions. */
  private rootProfileId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
    this.creator = new ShareRootFlatteningCopyCreator(page);
  }

  /**
   * Находит строку профиля корня кейса в таблице корневой папки Cal ID.
   * @returns Локатор строки таблицы.
   */
  get rootProfileRow(): Locator {
    if (this.rootProfileId === undefined)
      throw new Error(`Профиль "${data.rootProfileName}" не создан в Preconditions`);
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${this.rootProfileId}"]`);
  }

  /**
   * Находит кнопку 3dot строки профиля корня кейса.
   * @returns Локатор кнопки контекстного меню строки.
   */
  get rootRowMenuButton(): Locator {
    return this.rootProfileRow.locator('app-context-menu .dropdown-icon');
  }

  /**
   * Находит строку профиля корня кейса в дереве шага "3. SELECT PROFILES".
   * @returns Локатор строки профиля.
   */
  get rootTreeRow(): Locator {
    return this.getTreeProfile(data.rootProfileName);
  }

  /**
   * Находит строку папки кейса в дереве шага "3. SELECT PROFILES" по собственному названию.
   * @returns Локатор строки папки.
   */
  get caseFolderTreeRow(): Locator {
    return this.shareStep.locator(
      'li.ecu-profiles-and-folders-tree__row._folder:has(> .ecu-profiles-and-folders-tree__body > ' +
        `.ecu-profiles-and-folders-tree__line[title="${data.folderName}"])`,
    );
  }

  /**
   * Находит строку копии внутри папки кейса в дереве шага "3. SELECT PROFILES".
   * @returns Локатор строки профиля.
   */
  get nestedTreeRow(): Locator {
    return this.getNestedProfiles(this.caseFolderTreeRow).and(
      this.page.locator(`[title="${data.nestedProfileName}"]`),
    );
  }

  /**
   * Находит строки рейт-тегов шага "4. ADD USES".
   * @returns Локатор строк рейт-тегов.
   */
  get usesRows(): Locator {
    return this.shareStep.locator('li.state-add-uses-item');
  }

  /**
   * Находит счётчики "N profiles" строк рейт-тегов шага "4. ADD USES".
   * @returns Локатор счётчиков.
   */
  get usesCounters(): Locator {
    return this.usesRows.locator('.state-add-uses-item__profile-group-count');
  }

  /**
   * Находит заголовки показанных всплывающих уведомлений.
   * @returns Локатор заголовков уведомлений.
   */
  get shownNotificationTitles(): Locator {
    return this.page.locator('.notification-item app-notification-container .notification__title');
  }

  /**
   * Прокручивает таблицу корневой папки Cal ID (она подгружает по 15 строк), пока строка не появится.
   * @param row Строка таблицы.
   */
  async scrollTableToRow(row: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    await test.step(`Прокрутить таблицу до строки [локатор=${row}]`, () =>
      expect
        .poll(
          async () => {
            if ((await row.count()) > 0) return true;
            await rows.last().scrollIntoViewIfNeeded();
            await this.page.mouse.wheel(0, data.scrollStepPx);
            return (await row.count()) > 0;
          },
          { timeout: data.rowScrollTimeoutMs, intervals: [1_000] },
        )
        .toBe(true));
    await this.waitFor(row);
  }

  /**
   * Читает сумму чисел счётчиков "N profiles" шага "4. ADD USES".
   * @returns Сумма профилей по всем рейт-тегам.
   */
  async readUsesCounterSum(): Promise<number> {
    const counters = this.usesCounters;
    return test.step(`Прочитать счётчики профилей [локатор=${counters}]`, async () => {
      const texts = await counters.allInnerTexts();
      return texts.reduce((sum, text) => sum + Number(/\d+/.exec(text)?.[0] ?? Number.NaN), 0);
    });
  }

  /**
   * Удаляет папки кейса текущего прогона из корня Cal ID вместе с копиями внутри.
   */
  async deleteCaseFolders(): Promise<void> {
    const { folders = [] } = await this.creator.readFullList('public');
    const own = folders.filter((folder) => data.isCaseName(folder.name));
    if (own.length === 0) return;
    await this.openCalIdRoot();
    for (const folder of own) {
      await this.scrollTableToRow(this.findFolderRow(folder.id));
      await this.deleteFolderWithMenu(folder.id);
    }
  }

  /**
   * Preconditions: вход техником A, уборка остатков прогона (шары получателю, папка и копии), public-копия
   * "AAT-REAL ECMTCM public" в корне, папка кейса с public-копией "AAT-REAL pub 5" и стартовая таблица корня.
   * @param recipientEmail Email подготовленного техника-получателя.
   */
  async prepareRootFlatteningCase(recipientEmail: string): Promise<void> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    this.sharesCreated = true;
    await this.deleteRecipientShares();
    await this.deleteCaseFolders();
    await this.creator.deleteRunProfiles();
    this.rootProfileId = await this.creator.createPublicCopy(
      data.sources.root,
      data.rootProfileName,
    );
    const nestedId = await this.creator.createPublicCopy(
      data.sources.nested,
      data.nestedProfileName,
    );
    await this.openCalIdRoot();
    await this.createCaseFolder(data.folderName);
    await this.submitProfileMove(nestedId, data.folderName);
    await this.openCalIdRoot();
    await this.scrollTableToRow(this.rootProfileRow);
  }

  /**
   * Cleanup кейса: "Delete shares" получателю, удаление папки кейса с копией и копий прогона в корнях.
   */
  async cleanUpRootFlatteningCase(): Promise<void> {
    if (!this.loggedIn) return;
    if (await this.wizard.isVisible()) await this.page.reload();
    // Шара могла создаться, даже если ответ на "Share" не дождались: без записи удаление — no-op.
    this.sharesCreated = true;
    await cleanUpAll([
      () => this.deleteRecipientShares(),
      () => this.deleteCaseFolders(),
      () => this.creator.deleteRunProfiles(),
    ]);
  }

  /**
   * Сценарий AA-900492-001: "NEW SHARE" профиля корня и папки кейса; у получателя оба профиля
   * в корневой Public-папке, а папки отправителя нет.
   * @param fixtures Таблица корня Cal ID техника A, сессия получателя и текст пункта 9.1.
   */
  static async checkSharedProfilesFlattened({
    rootFlatteningPage: page,
    rootFlatteningRecipient: recipient,
    expectedResult,
  }: RootFlatteningFixtures): Promise<void> {
    const { expected } = data;
    const email = page.recipientEmail;

    // Шаг 1: кнопка 3dot в строке профиля корня.
    await page.hover(page.rootProfileRow);
    await page.click(page.rootRowMenuButton);
    await page.checkVisibility(page.getMenuItem(shareData.menu.share), expected.menu);

    // Шаг 2: "Share with technician".
    await page.click(page.getMenuItem(shareData.menu.share));
    await page.checkText(page.wizardTitle, buildExactText(shareData.wizardTitle), expected.wizard);

    // Шаг 3: Email получателя.
    await page.fillTechnicianEmail(email);
    await page.checkValue(page.technicianEmailInput, email, expected.email);
    await page.checkClass(page.nextButton, ENABLED_CLASS, expected.email);

    // Шаг 4: "Next".
    await page.submitNextStep('GET', shareData.api.availableCalIds);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.calId),
      expected.calIdStep,
    );

    // Шаг 5: "Next" при выбранном Cal ID F_SUPERDUTY_1112_67LCA.
    await page.waitFor(page.getCalIdItem(shareData.calId).locator('.wizard-row__checkmark img'));
    await page.submitNextStep('POST', shareData.api.availableProfiles);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.profiles),
      expected.profilesStep,
    );
    await page.checkVisibility(page.rootTreeRow, expected.profilesStep);
    await page.checkClass(page.rootTreeRow, CHECKED_CLASS, expected.profilesStep);

    // Шаг 6: чекбокс папки кейса; папка раскрывается, чтобы увидеть копию внутри.
    const folder = page.caseFolderTreeRow;
    await page.scrollToRow(folder);
    await page.expandTreeFolder(folder);
    await page.checkClass(folder, UNCHECKED_CLASS);
    await page.checkClass(page.nestedTreeRow, UNCHECKED_CLASS);
    await page.click(page.getTreeCheckbox(folder));
    await page.checkClass(folder, CHECKED_CLASS, expected.folderChecked);
    await page.checkVisibility(page.nestedTreeRow, expected.folderChecked);
    await page.checkClass(page.nestedTreeRow, CHECKED_CLASS, expected.folderChecked);
    await page.checkCheckbox(
      page.getTreeCheckboxInput(page.nestedTreeRow),
      {},
      expected.folderChecked,
    );

    // Шаг 7: "Next".
    const usesResponse = await page.submitNextStep('POST', shareData.api.uses);
    const usesItems = ((await usesResponse.json()) as UsesList).items ?? [];
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.uses),
      expected.usesStep,
    );
    await page.checkEqual(
      usesItems.reduce((sum, item) => sum + (item.ecuProfileCount ?? 0), 0),
      data.expectedProfileCount,
      'сумма ecuProfileCount ответа шага ADD USES',
      expected.usesStep,
    );
    await page.checkElementCount(page.usesRows, usesItems.length, expected.usesStep);
    for (const item of usesItems) {
      const tag = item.ecuProfileRate?.name;
      if (!tag) throw new Error('ответ uses без имени рейт-тега');
      await page.checkText(
        page.getUsesRow(tag).locator('.state-add-uses-item__profile-group-count'),
        buildExactText(formatProfileCount(item.ecuProfileCount ?? 0)),
        expected.usesStep,
      );
    }
    await page.checkEqual(
      await page.readUsesCounterSum(),
      data.expectedProfileCount,
      'сумма счётчиков "N profiles" шага ADD USES',
      expected.usesStep,
    );

    // Шаг 8: "Share".
    await page.submitShareCreation();
    await page.checkVisibility(
      page.shownNotificationTitles.filter({
        hasText: buildExactText(shareData.buildShareCreatedText(email)),
      }),
      expected.shared,
    );
    await page.checkElementCount(page.wizard, 0, expected.shared);

    // Шаг 9: получатель открывает корневую папку Cal ID на вкладке "PUBLIC (N)".
    const names = [data.rootProfileName, data.nestedProfileName];
    const list = await recipient.openCalIdRoot();
    for (const name of names)
      await recipient.checkVisibility(recipient.getProfileRow(name), expected.recipientRoot);
    await recipient.checkElementCount(
      recipient.getFolderRowsByPrefix(data.folderNameBase),
      0,
      expected.recipientRoot,
    );
    const listedNames = (list.profiles ?? []).map((profile) => profile.name);
    for (const name of names)
      await recipient.checkContains(
        listedNames,
        name,
        'профили корня получателя в API',
        expected.recipientRoot,
      );
    await recipient.checkEqual(
      (list.folders ?? []).some((item) => item.name.startsWith(data.folderNameBase)),
      false,
      `папки "${data.folderNameBase}…" в списке папок получателя в API`,
      expectedResult,
    );
  }
}
