import { test, type Locator, type Page, type Response } from '@playwright/test';
import { SUPPORT_FIRMWARE_COMMENTS as data } from '../testdata/supportFirmwareComments.w4.js';
import { WebPageObject } from './WebPageObject.w4.js';

type SupportFirmwareCommentsFixtures = Parameters<
  Parameters<typeof import('../testdata/supportFirmwareCommentsFixtures.w4.js').test>[2]
>[0];

/** Запись прошивки из ответа стенда на запрос списка, который отправило приложение. */
export type FirmwareRecord = { id: number; versionNumber: number; privateComments: string | null };

/** Отображение списка вкладки: подписи вкладок, заголовки столбцов и строки. */
type FirmwareTabView = { tabs: string[]; headers: string[]; rows: string[] };

/** Отображение раздела: вкладки AUTO AGENT 3/2/1 и боковая панель тестовой прошивки. */
export type FirmwareView = { lists: FirmwareTabView[]; panel: string };

/** Раздел "Firmware Versions" (список прошивок и боковая панель) для эмплои и администратора. */
export class SupportFirmwareCommentsPage extends WebPageObject {
  /**
   * Связывает раздел с браузерной страницей учётной записи.
   * @param page Браузерная страница учётной записи.
   * @param accountEnvName Имя переменной логина — для названий шагов.
   */
  constructor(
    readonly page: Page,
    readonly accountEnvName: string,
  ) {
    super();
  }

  /**
   * Находит вкладку "AUTO AGENT N".
   * @param hardwareVersion Номер вкладки.
   * @returns Локатор ссылки вкладки.
   */
  getTab(hardwareVersion: number): Locator {
    return this.page.locator(`a.tab[href="${data.buildTabPath(hardwareVersion)}"]`);
  }

  /**
   * Находит все вкладки раздела.
   * @returns Локатор ссылок вкладок.
   */
  get tabs(): Locator {
    return this.page.locator('app-routed-tab a.tab');
  }

  /**
   * Находит заголовки столбцов списка.
   * @returns Локатор подписей заголовков.
   */
  get headerCells(): Locator {
    return this.page.locator('app-table-header-cell .cell-name');
  }

  /**
   * Находит строки списка прошивок.
   * @returns Локатор строк.
   */
  get rows(): Locator {
    return this.page.locator('app-table-body-row.firmware-row');
  }

  /**
   * Находит строку прошивки по номеру версии.
   * @param versionNumber Номер версии.
   * @returns Локатор строки.
   */
  getRow(versionNumber: number): Locator {
    return this.rows.filter({
      has: this.page.locator('app-table-body-cell').first().getByText(String(versionNumber), {
        exact: true,
      }),
    });
  }

  /**
   * Находит поле поиска списка.
   * @returns Локатор поля поиска.
   */
  get searchInput(): Locator {
    return this.page.getByPlaceholder(data.searchPlaceholder);
  }

  /**
   * Находит боковую панель прошивки.
   * @returns Локатор панели.
   */
  get detailsPanel(): Locator {
    return this.page.locator('app-firmware-details');
  }

  /**
   * Находит блок "PRIVATE COMMENTS" боковой панели.
   * @returns Локатор блока.
   */
  get privateCommentsBlock(): Locator {
    return this.detailsPanel.locator('.firmware-details__panel-private-comments');
  }

  /**
   * Находит текст "PRIVATE COMMENTS" в режиме просмотра (по нажатию открывает редактирование).
   * @returns Локатор текста.
   */
  get privateCommentsPreview(): Locator {
    return this.privateCommentsBlock.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит поле ввода "PRIVATE COMMENTS".
   * @returns Локатор поля ввода.
   */
  get privateCommentsInput(): Locator {
    return this.privateCommentsBlock.locator('textarea');
  }

  /**
   * Находит кнопку сохранения "PRIVATE COMMENTS".
   * @returns Локатор кнопки.
   */
  get privateCommentsSaveButton(): Locator {
    return this.privateCommentsBlock.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Входит в AA web и ждёт стартовую страницу "Firmware Versions".
   * @param account Имена переменных окружения логина и пароля.
   * @param account.emailEnv Переменная логина.
   * @param account.passwordEnv Переменная пароля.
   */
  async submitLogin(account: { emailEnv: string; passwordEnv: string }): Promise<void> {
    await test.step(`Открыть форму входа [учётная_запись=${account.emailEnv}]`, async () => {
      await this.page.goto(data.readEnv('WEB_BASE_URL'), { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), data.readEnv(account.emailEnv), {
      sensitive: true,
    });
    await this.fill(
      this.page.locator('input[name="password"]'),
      data.readEnv(account.passwordEnv),
      { sensitive: true },
    );
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться стартовой страницы [путь=${data.startPath}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.startPath), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.rows.first());
  }

  /**
   * Открывает список раздела заново (полная загрузка вкладки тестовой прошивки).
   */
  async openFirmwareList(): Promise<void> {
    const path = data.buildTabPath(data.testHardwareVersion);
    await test.step(`Открыть список прошивок [учётная_запись=${this.accountEnvName}, путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.readEnv('WEB_BASE_URL')).toString(), {
        timeout: data.loginTimeoutMs,
      });
    });
    await this.waitFor(this.rows.first());
  }

  /**
   * Читает записи прошивок из ответа на запрос списка, который отправило приложение.
   * @param response Ответ стенда на запрос списка вкладки.
   * @returns Записи прошивок.
   */
  async readListRecords(response: Response): Promise<FirmwareRecord[]> {
    if (!response.ok()) throw new Error(`Список прошивок: HTTP ${response.status()}`);
    const body = (await response.json()) as { records: FirmwareRecord[] };
    return body.records.map(({ id, versionNumber, privateComments }) => ({
      id,
      versionNumber,
      privateComments,
    }));
  }

  /**
   * Открывает вкладку тестовой прошивки с сортировкой по возрастанию версии и читает самые старые
   * прошивки из ответа приложения (кандидаты в тестовую прошивку). Приложение запоминает сортировку
   * в браузере, поэтому вызывается на странице отдельного контекста, а не на сравниваемой странице.
   * @returns Записи прошивок.
   */
  async readCandidateFirmware(): Promise<FirmwareRecord[]> {
    await this.openTab(data.testHardwareVersion);
    const records = await this.readListRecords(await this.sortListBy(data.candidatesSort));
    await this.waitFor(this.getRow(records[0]?.versionNumber ?? 0));
    return records;
  }

  /**
   * Нажимает заголовок столбца, пока приложение не запросит список в нужной сортировке.
   * @param sort Ключ столбца и направление сортировки.
   * @param sort.sortBy Ключ столбца.
   * @param sort.sortDir Направление.
   * @returns Ответ стенда на запрос списка в нужной сортировке.
   */
  async sortListBy(sort: { sortBy: string; sortDir: string }): Promise<Response> {
    const name = data.sortColumnNames[sort.sortBy];
    if (!name) throw new Error(`Неизвестный столбец сортировки: ${sort.sortBy}`);
    const header = this.page
      .locator('app-table-header-row app-table-header-cell .cell.cursor-pointer')
      .filter({
        has: this.page.locator('.cell-name', { hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') }),
      });
    for (let attempt = 0; attempt < data.sortClicksLimit; attempt += 1) {
      const response = this.waitForResponse(this.page, (item) => {
        const url = new URL(item.url());
        return (
          item.request().method() === 'GET' &&
          url.pathname.endsWith(data.listApiPath(data.testHardwareVersion)) &&
          url.searchParams.get('sortBy') === sort.sortBy &&
          (url.searchParams.get('skip') ?? '0') === '0'
        );
      });
      await this.click(header);
      const answer = await response;
      if (new URL(answer.url()).searchParams.get('sortDir') === sort.sortDir) {
        await this.waitFor(this.rows.first());
        return answer;
      }
    }
    throw new Error(`Список не отсортирован: ${sort.sortBy} ${sort.sortDir}`);
  }

  /**
   * Открывает список и боковую панель прошивки заново и читает сохранённое значение "PRIVATE COMMENTS"
   * из ответа приложения на поиск прошивки.
   * @param versionNumber Номер версии прошивки.
   * @returns Значение комментария; пустое значение — пустая строка.
   */
  async readSavedComment(versionNumber: number): Promise<string> {
    await this.openFirmwareList();
    const record = await this.openFirmwarePanel(versionNumber);
    return record.privateComments ?? '';
  }

  /**
   * Открывает вкладку "AUTO AGENT N" и ждёт её список.
   * @param hardwareVersion Номер вкладки.
   */
  async openTab(hardwareVersion: number): Promise<void> {
    const path = data.buildTabPath(hardwareVersion);
    if (new URL(this.page.url()).pathname !== path) {
      const response = this.waitForResponse(this.page, (item) =>
        new URL(item.url()).pathname.endsWith(data.listApiPath(hardwareVersion)),
      );
      await this.click(this.getTab(hardwareVersion));
      const [first] = await this.readListRecords(await response);
      // Список вкладки сменяется не сразу: ждём первую строку из ответа на переключение.
      if (first) await this.waitFor(this.getRow(first.versionNumber).and(this.rows.first()));
    }
    await this.waitFor(this.getTab(hardwareVersion).and(this.page.locator('.active')));
    await this.waitFor(this.rows.first());
  }

  /**
   * Читает отображение открытой вкладки: подписи вкладок, заголовки и строки.
   * @param hardwareVersion Номер открытой вкладки.
   * @returns Отображение списка.
   */
  readTabView(hardwareVersion: number): Promise<FirmwareTabView> {
    return this.performAction(
      `Прочитать список вкладки [учётная_запись=${this.accountEnvName}, вкладка=${hardwareVersion}]`,
      async () => ({
        tabs: (await this.tabs.allInnerTexts()).map((text) => text.trim()),
        headers: (await this.headerCells.allInnerTexts()).map((text) => text.trim()),
        rows: (await this.rows.allInnerTexts()).map((text) => text.trim()),
      }),
    );
  }

  /**
   * Находит тестовую прошивку поиском на вкладке и открывает её боковую панель.
   * @param versionNumber Номер версии тестовой прошивки.
   * @returns Запись прошивки из ответа приложения на поиск.
   */
  async openFirmwarePanel(versionNumber: number): Promise<FirmwareRecord> {
    await this.openTab(data.testHardwareVersion);
    const response = this.waitForResponse(
      this.page,
      (item) =>
        new URL(item.url()).pathname.endsWith(data.listApiPath(data.testHardwareVersion)) &&
        new URL(item.url()).searchParams.get('search') === String(versionNumber),
    );
    await this.fill(this.searchInput, String(versionNumber));
    const records = await this.readListRecords(await response);
    const record = records.find((item) => item.versionNumber === versionNumber);
    if (!record) throw new Error(`Прошивка ${versionNumber} не найдена поиском`);
    await this.click(this.getRow(versionNumber).locator('app-table-body-cell').first());
    await this.waitFor(
      this.detailsPanel
        .locator('app-pair-content')
        .getByText(String(versionNumber), { exact: true }),
    );
    await this.waitFor(this.privateCommentsPreview);
    return record;
  }

  /**
   * Читает текст боковой панели прошивки.
   * @returns Текст панели.
   */
  readPanelText(): Promise<string> {
    return this.performAction(
      `Прочитать боковую панель [учётная_запись=${this.accountEnvName}, локатор=${this.detailsPanel}]`,
      () => this.detailsPanel.innerText(),
    );
  }

  /**
   * Читает отображаемое значение "PRIVATE COMMENTS" боковой панели.
   * @returns Отображаемый текст поля.
   */
  readDisplayedComment(): Promise<string> {
    return this.performAction(
      `Прочитать поле [учётная_запись=${this.accountEnvName}, поле=${data.commentField}]`,
      async () => (await this.privateCommentsPreview.innerText()).trim(),
    );
  }

  /**
   * Шаг 1 и чтение для сравнения: вкладки AUTO AGENT 3/2/1 и боковая панель тестовой прошивки.
   * @param versionNumber Номер версии тестовой прошивки.
   * @returns Отображение раздела.
   */
  async collectFirmwareView(versionNumber: number): Promise<FirmwareView> {
    const lists: FirmwareTabView[] = [];
    await this.openFirmwareList();
    for (const hardwareVersion of data.hardwareVersions) {
      await this.openTab(hardwareVersion);
      lists.push(await this.readTabView(hardwareVersion));
    }
    await this.openFirmwarePanel(versionNumber);
    return { lists, panel: await this.readPanelText() };
  }

  /**
   * Шаг 2: вводит значение "PRIVATE COMMENTS" в открытой боковой панели.
   * @param value Новое значение.
   */
  async fillPrivateComments(value: string): Promise<void> {
    await this.click(this.privateCommentsPreview);
    await this.waitFor(this.privateCommentsInput);
    await this.fill(this.privateCommentsInput, value);
  }

  /**
   * Шаг 3: сохраняет "PRIVATE COMMENTS" и ждёт ответ сохранения.
   * @param firmwareId Идентификатор прошивки.
   * @returns HTTP-статус сохранения.
   */
  async savePrivateComments(firmwareId: number): Promise<number> {
    const path = data.buildPrivateCommentsApiPath(firmwareId);
    const response = this.waitForResponse(
      this.page,
      (item) => item.request().method() === 'PUT' && new URL(item.url()).pathname === path,
    );
    await this.click(this.privateCommentsSaveButton);
    const status = (await response).status();
    await this.waitFor(this.privateCommentsInput, 'hidden');
    return status;
  }

  /**
   * Cleanup: возвращает исходное значение "PRIVATE COMMENTS", если оно изменено.
   * @param firmware Тестовая прошивка с исходным значением.
   */
  async restorePrivateComments(firmware: FirmwareRecord): Promise<void> {
    const original = firmware.privateComments ?? '';
    if ((await this.readSavedComment(firmware.versionNumber)) === original) return;
    await this.fillPrivateComments(original);
    await this.savePrivateComments(firmware.id);
    await this.checkEqual(
      await this.readSavedComment(firmware.versionNumber),
      original,
      data.commentField,
    );
  }

  /**
   * Сценарий AA-901372-001: список и панель как у администратора (1.1), сохранение комментария (3.1).
   * @param fixtures Страницы эмплои и администратора, тестовая прошивка и текст пункта 3.1.
   */
  static async checkFirmwareLikeAdmin({
    supportFirmwarePage: support,
    adminFirmwarePage: admin,
    testFirmware,
    expectedResult,
  }: SupportFirmwareCommentsFixtures): Promise<void> {
    const version = testFirmware.versionNumber;
    // Шаг 1: эмплои открывает вкладки AUTO AGENT 3/2/1 и боковую панель; администратор — то же.
    let supportView = await support.collectFirmwareView(version);
    let adminView = await admin.collectFirmwareView(version);
    if (JSON.stringify(supportView) !== JSON.stringify(adminView)) {
      // Другие кейсы могут добавить прошивку между чтениями — перечитываем обе стороны один раз.
      supportView = await support.collectFirmwareView(version);
      adminView = await admin.collectFirmwareView(version);
    }
    // 1.1: список и боковая панель отображаются так же, как у администратора.
    await support.checkDeepEqual(supportView, adminView, 'Firmware Versions', data.expected11);
    // Шаг 2: изменить PRIVATE COMMENTS тестовой прошивки.
    await support.fillPrivateComments(data.newComment);
    // Шаг 3: сохранить изменение.
    const status = await support.savePrivateComments(testFirmware.id);
    const supportDisplayed = await support.readDisplayedComment();
    await admin.openFirmwareList();
    await admin.openFirmwarePanel(version);
    // 3.1: изменения сохраняются и отображаются так же, как у администратора.
    await support.checkDeepEqual(
      {
        status,
        saved: await support.readSavedComment(version),
        support: supportDisplayed,
        admin: await admin.readDisplayedComment(),
      },
      { status: 200, saved: data.newComment, support: data.newComment, admin: data.newComment },
      data.commentField,
      expectedResult,
    );
  }
}
