import { expect, test, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { REQUEST_MORE_OWNER_CONTACTS as data } from '../testdata/requestMoreOwnerContacts.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import type { OwnerOverview } from './RequestMorePhoneOwnerPage.js';

type RequestMoreOwnerContactsFixtures = Parameters<
  Parameters<typeof import('../testdata/requestMoreOwnerContactsFixtures.js').test>[2]
>[0];

/** Профиль из списка корневой папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Данные кейса, подготовленные в Preconditions для сценария техника A. */
export type RequestMoreCaseData = {
  phoneOwnerOverview: OwnerOverview;
  phoneOwnerProfileId: number;
  ownerEmail: string;
  ownerProfileId: number;
};

/**
 * Формирует регулярное выражение совпадения текста с точностью до пробелов.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatSpacedText(text: string): RegExp {
  const words = text
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^\\s*${words.join('\\s+')}\\s*$`);
}

/**
 * Техник A кейса AA-900357-001: скачивание F1112C67E.bin, вкладка "TECH-TO-TECH SHARING (0)" расшаренных
 * ему профилей и окно "REQUEST MORE" с контактными данными владельца профиля.
 */
export class RequestMoreOwnerContactsPage extends EcuProfileCreationPage {
  /** Данные, подготовленные в Preconditions. */
  private caseData: RequestMoreCaseData | undefined;

  /**
   * Находит активную вкладку профиля.
   * @returns Локатор активной вкладки.
   */
  get sharingTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит ссылку "Request more" вкладки "TECH-TO-TECH SHARING".
   * @returns Локатор ссылки.
   */
  get requestMoreLink(): Locator {
    return this.page.locator('app-ecu-profile-sharing .owner__uses-request-more');
  }

  /**
   * Находит окно "REQUEST MORE" (хост Playwright считает скрытым, видимость проверяется по содержимому).
   * @returns Локатор окна.
   */
  get requestMoreWindow(): Locator {
    return this.page.locator('app-request-more-modal');
  }

  /**
   * Находит заголовок окна "REQUEST MORE".
   * @returns Локатор заголовка.
   */
  get windowTitle(): Locator {
    return this.requestMoreWindow.locator('app-modal-header .title');
  }

  /**
   * Находит пару окна с аватаркой владельца.
   * @returns Локатор пары.
   */
  get ownerPair(): Locator {
    return this.requestMoreWindow
      .locator('app-pair')
      .filter({ has: this.page.locator('app-avatar') });
  }

  /**
   * Находит аватарку или плейсхолдер аватарки владельца.
   * @returns Локатор изображения или плейсхолдера.
   */
  get ownerAvatar(): Locator {
    return this.ownerPair.locator('app-avatar img, app-avatar .placeholder').first();
  }

  /**
   * Находит название компании владельца рядом с аватаркой.
   * @returns Локатор названия.
   */
  get ownerName(): Locator {
    return this.ownerPair.locator('app-pair-content .truncated-text-inner');
  }

  /**
   * Находит подпись пары окна.
   * @param label Подпись пары.
   * @returns Локатор подписи.
   */
  getPairKey(label: string): Locator {
    return this.requestMoreWindow
      .locator('app-pair-key')
      .filter({ hasText: formatSpacedText(label) });
  }

  /**
   * Находит значение пары окна по её подписи.
   * @param label Подпись пары.
   * @returns Локатор значения.
   */
  getPairContent(label: string): Locator {
    return this.requestMoreWindow
      .locator('app-pair')
      .filter({
        // Вложенный локатор ищется внутри app-pair, поэтому строится от страницы, а не от окна.
        has: this.page.locator('app-pair-key', { hasText: formatSpacedText(label) }),
      })
      .locator('app-pair-content');
  }

  /**
   * Находит ссылку Email владельца в окне.
   * @returns Локатор ссылки mailto.
   */
  get ownerEmailLink(): Locator {
    return this.getPairContent(data.labels.email).locator('a[href^="mailto:"]');
  }

  /**
   * Находит кнопку закрытия окна.
   * @returns Локатор кнопки.
   */
  get closeWindowButton(): Locator {
    return this.requestMoreWindow.locator('app-modal-close-button');
  }

  /**
   * Читает профили корневой папки Cal ID техника A через API с параметрами UI.
   * @returns Профили корневой папки.
   */
  async readCalIdProfiles(): Promise<ListedProfile[]> {
    return test.step(`Прочитать профили папки Cal ID [путь=${data.api.listPath}]`, async () => {
      const response = await this.page.request.get(
        new URL(data.api.list, data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`GET ${data.api.listPath}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Дожидается профиля в корневой папке Cal ID техника A и читает его идентификатор.
   * @param name Имя профиля.
   * @returns Идентификатор профиля.
   */
  async waitForProfileId(name: string): Promise<number> {
    let id: number | undefined;
    await test.step(`Дождаться профиля в папке Cal ID [профиль=${name}]`, async () => {
      await expect
        .poll(
          async () => {
            id = (await this.readCalIdProfiles()).find((profile) => profile.name === name)?.id;
            return id !== undefined;
          },
          { timeout: data.sharedProfileWaitMs },
        )
        .toBe(true);
    });
    if (id === undefined) throw new Error(`Профиль "${name}" не найден в Cal ID ${data.calId}`);
    return id;
  }

  /**
   * Preconditions: скачивает F1112C67E.bin с вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1"
   * (кнопка "Download" блока "ECM CALIBRATION FILE", пароль {{TEST_PASSWORD}}, "Confirm").
   * @returns Содержимое скачанного файла.
   */
  async fetchEcmFile(): Promise<Buffer> {
    await this.restoreAccountPasswordMethod();
    const id = await this.waitForProfileId(data.sourceProfile);
    await this.openRoute(data.routes.buildFiles(id));
    // Блок калибровочных файлов содержит строки ECM и TCM: нужна ссылка строки F1112C67E.bin.
    const ecmLink = this.ecmCalibrationPanel
      .locator('.file-name')
      .filter({ hasText: data.ecmFileName })
      .locator('.download-link')
      .first();
    await this.waitFor(ecmLink);
    await this.waitFor(
      this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new'),
      'hidden',
    );
    await this.click(ecmLink);
    await this.fill(this.modalPasswordInput, data.readEnv('TEST_PASSWORD'), { sensitive: true });
    const download = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      download.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
    return test.step(`Прочитать скачанный файл [файл=${data.ecmFileName}]`, async () =>
      readFile(await download.path()));
  }

  /**
   * Запоминает данные кейса, подготовленные в Preconditions.
   * @param caseData Значения OVERVIEW техника B, Email владельца и идентификаторы профилей.
   */
  rememberCaseData(caseData: RequestMoreCaseData): void {
    this.caseData = caseData;
  }

  /**
   * Возвращает данные кейса, подготовленные в Preconditions.
   * @returns Данные кейса.
   */
  getCaseData(): RequestMoreCaseData {
    if (!this.caseData) throw new Error('Preconditions кейса не выполнены');
    return this.caseData;
  }

  /**
   * Открывает вкладку "TECH-TO-TECH SHARING (0)" профиля и дожидается ссылки "Request more".
   * @param id Идентификатор профиля в папке Cal ID техника A.
   */
  async openSharingTab(id: number): Promise<void> {
    await this.openRoute(data.routes.buildSharing(id));
    await test.step(`Дождаться вкладки шаринга [профиль=${id}]`, async () => {
      await this.requestMoreLink.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
    await this.checkText(this.sharingTab, data.texts.sharingTab);
    await this.checkText(this.requestMoreLink, data.texts.requestMore);
  }

  /**
   * Нажимает "Request more" и дожидается заголовка окна.
   */
  async openRequestMoreWindow(): Promise<void> {
    await this.click(this.requestMoreLink);
    await test.step(`Дождаться окна REQUEST MORE [локатор=${this.windowTitle}]`, async () => {
      await this.windowTitle.waitFor({ timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Читает Email владельца в окне: текст и адрес ссылки.
   * @returns Текст и href ссылки Email.
   */
  readOwnerEmail(): Promise<{ text: string; href: string }> {
    return test.step(`Прочитать Email владельца в окне [локатор=${this.ownerEmailLink}]`, async () => ({
      // Длинный адрес отрисован несколькими частями (перенос между ними), поэтому пробельные символы убираются.
      text: ((await this.ownerEmailLink.textContent()) ?? '').replace(/\s+/g, ''),
      href: (await this.ownerEmailLink.getAttribute('href')) ?? '',
    }));
  }

  /**
   * Закрывает окно "REQUEST MORE", если оно открыто (шаг 2 и Cleanup).
   */
  async closeRequestMoreWindow(): Promise<void> {
    if (!(await this.closeWindowButton.count())) return;
    await this.click(this.closeWindowButton);
    await this.waitFor(this.requestMoreWindow, 'detached');
  }

  /**
   * Сценарий AA-900357-001: "Request more" профиля техника B с телефоном, закрытие окна и "Request more"
   * профиля владельца без телефона.
   * @param fixtures Стартовая вкладка техника A и текст ожидаемого результата.
   */
  static async checkRequestMoreOwnerContacts({
    requestMoreOwnerContactsPage: page,
    expectedResult,
  }: RequestMoreOwnerContactsFixtures): Promise<void> {
    const { expected, labels } = data;
    const { phoneOwnerOverview: overview, ownerEmail, ownerProfileId } = page.getCaseData();

    // Шаг 1: "Request more" на вкладке "TECH-TO-TECH SHARING (0)" профиля "AAT-REAL B rated".
    await page.openRequestMoreWindow();

    // 1.1: окно "REQUEST MORE", аватарка или плейсхолдер, название компании, поля телефона и Email.
    await page.checkVisibility(page.windowTitle, expected.windowOpened);
    await page.checkText(page.windowTitle, data.texts.windowTitle, expected.windowOpened);
    await page.checkVisibility(page.ownerAvatar, expected.windowOpened);
    await page.checkVisibility(page.ownerName, expected.windowOpened);
    await page.checkText(page.ownerName, formatSpacedText(overview.name), expected.windowOpened);
    await page.checkVisibility(page.getPairKey(labels.phone), expected.windowOpened);
    await page.checkVisibility(page.getPairKey(labels.email), expected.windowOpened);

    // 1.2: телефон и Email совпадают с "Contact phone" и "Send replies to" из OVERVIEW техника B.
    await page.checkText(
      page.getPairContent(labels.phone),
      formatSpacedText(overview.phone),
      expected.phoneOwnerValues,
    );
    await page.checkVisibility(page.ownerEmailLink, expected.phoneOwnerValues);
    const phoneOwnerEmail = await page.readOwnerEmail();
    // Email сравнивается признаком совпадения, чтобы адрес не попал в название шага отчёта.
    await page.checkEqual(
      phoneOwnerEmail.text.toLowerCase() === overview.supportEmail.toLowerCase(),
      true,
      'Email в окне совпадает с "Send replies to" техника B',
      expected.phoneOwnerValues,
    );
    await page.checkEqual(
      phoneOwnerEmail.href.toLowerCase() === `mailto:${overview.supportEmail}`.toLowerCase(),
      true,
      'Ссылка mailto в окне ведёт на Email техника B',
      expected.phoneOwnerValues,
    );

    // Шаг 2: закрыть окно "REQUEST MORE".
    await page.closeRequestMoreWindow();

    // Шаг 3: "Request more" на вкладке "TECH-TO-TECH SHARING (0)" профиля "AA-900357 profile".
    await page.openSharingTab(ownerProfileId);
    await page.openRequestMoreWindow();

    // 3.1: телефон "—", Email владельца без телефона.
    await page.checkText(page.windowTitle, data.texts.windowTitle, expected.phonelessOwner);
    await page.checkText(
      page.getPairContent(labels.phone),
      formatSpacedText(data.emptyValue),
      expected.phonelessOwner,
    );
    await page.checkVisibility(page.ownerEmailLink, expected.phonelessOwner);
    const ownerWindowEmail = await page.readOwnerEmail();
    await page.checkEqual(
      ownerWindowEmail.href.toLowerCase() === `mailto:${ownerEmail}`.toLowerCase(),
      true,
      'Ссылка mailto в окне ведёт на Email владельца без телефона',
      expected.phonelessOwner,
    );
    await page.checkEqual(
      ownerWindowEmail.text.toLowerCase() === ownerEmail.toLowerCase(),
      true,
      'Email в окне совпадает с Email владельца без телефона',
      expectedResult,
    );
  }
}
