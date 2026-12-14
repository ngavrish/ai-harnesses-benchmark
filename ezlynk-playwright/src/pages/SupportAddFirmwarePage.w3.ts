import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
  type Response,
} from '@playwright/test';
import {
  SUPPORT_ADD_FIRMWARE as data,
  type SupportAccount,
} from '../testdata/supportAddFirmware.w3.js';
import { WebPageObject } from './WebPageObject.w3.js';

type SupportAddFirmwareFixtures = Parameters<
  Parameters<typeof import('../testdata/supportAddFirmwareFixtures.w3.js').test>[2]
>[0];

/** Запись прошивки из ответов POST /api/admin/Firmware и GET /api/admin/Firmware/list/3. */
type FirmwareRecord = {
  id: number;
  versionNumber: unknown;
  key: string | null;
  hardwareVersion: number;
};

/** Ответ GET /api/web-application/operation/info: роль текущего пользователя. */
type OperationInfo = { user?: { roleRealm?: { alias?: string } } };

/** Созданная прошивка: ответ POST и её запись в списке, который приложение перезагрузило. */
type AddedFirmware = { created: FirmwareRecord; listed: FirmwareRecord | undefined };

/**
 * Результат пункта 6.1: вкладка и тип устройства из её адреса, строка и панель новой прошивки,
 * запись в списке, полученном приложением.
 */
type AddedFirmwareView = {
  tab: string;
  tabHardwareType: number;
  rowVisible: boolean;
  panelKey: string;
  listKey: string | null;
  listHardwareVersion: number;
};

/**
 * Собирает тестовый файл прошивки AA3: нулевой буфер с версией uint32 LE по смещению 16.
 * @param version Номер версии файла.
 * @returns Имя, тип и содержимое файла для setInputFiles.
 */
function buildFirmwareFile(version: number): { name: string; mimeType: string; buffer: Buffer } {
  const buffer = Buffer.alloc(data.file.size);
  buffer.writeUInt32LE(version, data.file.versionOffset);
  return { name: data.file.name, mimeType: data.file.mimeType, buffer };
}

/**
 * Форматирует номер версии так, как его показывает подсказка мастера (131208 → 13.12.08).
 * @param version Номер версии файла.
 * @returns Версия в формате XX.XX.XX.
 */
function formatFirmwareVersion(version: number): string {
  const parts = [
    Math.floor(version / 10_000) % 100,
    Math.floor(version / 100) % 100,
    version % 100,
  ];
  return parts.map((part) => String(part).padStart(2, '0')).join('.');
}

/**
 * Проверяет, что путь адреса совпадает с путём API (без учёта регистра).
 * @param url Адрес запроса.
 * @param path Путь API в нижнем регистре.
 * @returns true при совпадении.
 */
function isApiPath(url: string, path: string): boolean {
  return new URL(url).pathname.toLowerCase() === path;
}

/**
 * Проверяет, что запрос — создание прошивки POST /api/admin/Firmware.
 * @param request Запрос страницы.
 * @returns true для запроса создания.
 */
function isCreateRequest(request: Request): boolean {
  return request.method() === 'POST' && isApiPath(request.url(), data.api.create);
}

/**
 * Раздел "Firmware Versions" в сессии сотрудника поддержки (эмплои администратора): вход,
 * мастер "Add firmware" (файл AA3, ключ, тип устройства, подтверждение), список и боковая панель.
 */
export class SupportAddFirmwarePage extends WebPageObject {
  /**
   * Связывает страницу с браузерной страницей, адресом стенда и учётной записью.
   * @param page Браузерная страница теста.
   * @param baseUrl Адрес AA web стенда.
   * @param account Учётная запись сессии.
   */
  constructor(
    readonly page: Page,
    readonly baseUrl: string,
    readonly account: SupportAccount,
  ) {
    super();
  }

  /**
   * Находит поле Email формы входа.
   * @returns Локатор поля.
   */
  get emailInput(): Locator {
    return this.page.locator('input[name="email"]');
  }

  /**
   * Находит поле Password формы входа.
   * @returns Локатор поля.
   */
  get passwordInput(): Locator {
    return this.page.locator('input[name="password"]');
  }

  /**
   * Находит кнопку "Log in" формы входа.
   * @returns Локатор кнопки.
   */
  get logInButton(): Locator {
    return this.page.locator('form app-button').filter({ hasText: data.texts.logIn });
  }

  /**
   * Находит вкладки раздела по типу устройства.
   * @returns Локатор вкладок.
   */
  get firmwareTabs(): Locator {
    return this.page.locator('app-routed-tab a.tab');
  }

  /**
   * Находит активную вкладку раздела.
   * @returns Локатор вкладки.
   */
  get activeTab(): Locator {
    return this.page.locator('app-routed-tab a.tab.active');
  }

  /**
   * Находит строки прошивок.
   * @returns Локатор строк списка.
   */
  get firmwareRows(): Locator {
    return this.page.locator('app-table-body-row.firmware-row');
  }

  /**
   * Находит боковую панель прошивки.
   * @returns Локатор панели.
   */
  get firmwareDetails(): Locator {
    return this.page.locator('app-firmware-details');
  }

  /**
   * Находит значение пары "Firmware key" боковой панели прошивки.
   * @returns Локатор app-pair-content.
   */
  get panelFirmwareKey(): Locator {
    return this.firmwareDetails
      .locator('app-pair', {
        has: this.page.locator('app-pair-key', { hasText: data.texts.firmwareKeyPair }),
      })
      .locator('app-pair-content');
  }

  /**
   * Находит кнопку "Add firmware".
   * @returns Локатор кнопки.
   */
  get addFirmwareButton(): Locator {
    return this.page.locator('app-admin-firmware-create-button');
  }

  /**
   * Находит модальное окно мастера.
   * @returns Локатор окна.
   */
  get wizardModal(): Locator {
    return this.page.locator('app-modal-responsive');
  }

  /**
   * Находит текущий (видимый) шаг мастера.
   * @returns Локатор шага.
   */
  get activeStep(): Locator {
    return this.wizardModal.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит скрытое поле выбора файла прошивки.
   * @returns Локатор input[type=file].
   */
  get fileInput(): Locator {
    return this.wizardModal.locator('app-firmware-file-upload input[type=file]');
  }

  /**
   * Находит подсказку с версией загруженного файла ("Your firmware version is …").
   * @returns Локатор подсказки.
   */
  get versionTip(): Locator {
    return this.wizardModal.locator('app-firmware-file-upload .firmware-version');
  }

  /**
   * Находит подсказку ошибки проверки файла.
   * @returns Локатор подсказки.
   */
  get validationTip(): Locator {
    return this.wizardModal.locator('[error-validation]');
  }

  /**
   * Находит иконку удаления загруженного файла.
   * @returns Локатор иконки.
   */
  get removeFileIcon(): Locator {
    return this.wizardModal.locator('app-single-file .remove-icon');
  }

  /**
   * Находит поле "FIRMWARE KEY".
   * @returns Локатор поля.
   */
  get firmwareKeyInput(): Locator {
    return this.wizardModal.locator('input[name=firmwareKey]');
  }

  /**
   * Находит переключатель "HARDWARE TYPE" Auto Agent 3.
   * @returns Локатор app-radio.
   */
  get hardwareTypeRadio(): Locator {
    return this.wizardModal.locator('app-radio', { hasText: data.texts.hardwareType });
  }

  /**
   * Находит отметку переключателя Auto Agent 3 (класс checked у выбранного).
   * @returns Локатор .dot.
   */
  get hardwareTypeDot(): Locator {
    return this.hardwareTypeRadio.locator('.dot');
  }

  /**
   * Находит кнопку подвала текущего шага мастера.
   * @param label Подпись кнопки.
   * @returns Локатор кнопки.
   */
  findStepButton(label: RegExp): Locator {
    return this.activeStep.locator('app-button', { hasText: label });
  }

  /**
   * Находит строку прошивки по номеру версии.
   * @param version Номер версии.
   * @returns Локатор строки.
   */
  findFirmwareRow(version: string): Locator {
    const versionName = this.page.locator('.firmware-number-name', {
      hasText: new RegExp(`^\\s*${version}\\s*$`),
    });
    return this.firmwareRows.filter({ has: versionName });
  }

  /**
   * Ожидает ответ API с путём (без учёта регистра); слушатель подключается до действия.
   * @param path Путь API в нижнем регистре.
   * @param method HTTP-метод запроса.
   * @returns Ожидание ответа.
   */
  waitForApi(path: string, method = 'GET'): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isApiPath(response.url(), path),
      { timeout: data.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /** Дожидается задержки app-button (отсчёт performance.now() от загрузки документа, с запасом). */
  async waitForClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction((ms) => performance.now() >= ms, data.buttonClickDelayMs);
    });
  }

  /**
   * Дожидается, пока строки списка покажут версии из ответа API.
   * @param records Записи ответа списка.
   */
  async waitForListRows(records: FirmwareRecord[]): Promise<void> {
    const versions = records.map(({ versionNumber }) => String(versionNumber));
    await test.step(`Дождаться строк списка прошивок [строк=${versions.length}]`, () =>
      this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body-row.firmware-row .firmware-number-name')]
            .map((element) => element.textContent?.trim() ?? '')
            .join('\n') === expected.join('\n'),
        versions,
        { timeout: data.pageLoadTimeoutMs },
      ));
  }

  /**
   * Читает записи ответа списка прошивок.
   * @param pending Ожидание ответа списка.
   * @returns Записи первой страницы.
   */
  async readListResponse(pending: Promise<Response>): Promise<FirmwareRecord[]> {
    const response = await test.step(`Дождаться списка прошивок [api=${data.api.list}]`, () =>
      pending);
    if (!response.ok()) throw new Error(`Список прошивок: HTTP ${response.status()}`);
    return ((await response.json()) as { records: FirmwareRecord[] }).records;
  }

  /**
   * Входит учётной записью сессии через форму и дожидается списка стартовой вкладки AUTO AGENT 3.
   */
  async logIn(): Promise<void> {
    await this.page.context().clearCookies();
    await this.goto(this.page, new URL(data.routes.login, this.baseUrl).href);
    await this.fill(this.emailInput, this.account.email, { sensitive: true });
    await this.fill(this.passwordInput, this.account.password, { sensitive: true });
    await this.waitForClickDelay();
    const login = this.waitForApi(data.api.login, 'POST');
    const list = this.waitForApi(data.api.list);
    await this.click(this.logInButton);
    const response = await test.step(`Дождаться ответа входа [api=${data.api.login}]`, () => login);
    if (!response.ok()) throw new Error(`Вход ${this.account.envName}: HTTP ${response.status()}`);
    await test.step(`Дождаться стартовой страницы [адрес=${data.firmwareUrl.source}]`, () =>
      this.page.waitForURL(data.firmwareUrl, { timeout: data.pageLoadTimeoutMs }));
    await this.waitForListRows(await this.readListResponse(list));
  }

  /** Версия файла прошивки, прочитанная с экрана в preconditions (последняя версия плюс один). */
  nextVersion = Number.NaN;

  /**
   * Открывает вкладку AUTO AGENT 3 с сортировкой по убыванию версии и читает роль из ответа
   * GET /api/web-application/operation/info, который приложение само отправляет при загрузке.
   * Дожидается, пока строки на экране совпадут с ответом списка, который получило приложение.
   * @returns Алиас роли либо пустая строка.
   */
  async openSortedListAndReadRole(): Promise<string> {
    return test.step(`Прочитать роль пользователя при открытии списка [адрес=${data.routes.sortedFirmware}]`, async () => {
      let role: string | undefined;
      let records: FirmwareRecord[] | undefined;
      await this.page.goto(new URL(data.routes.sortedFirmware, this.baseUrl).href, {
        waitUntil: 'commit',
        timeout: data.pageLoadTimeoutMs,
      });
      // Тела читаются внутри предиката: после завершения навигации они могут быть недоступны.
      const info = this.page.waitForResponse(
        async (response) => {
          if (response.request().method() !== 'GET' || !isApiPath(response.url(), data.api.info))
            return false;
          const body = (await response.json().catch(() => ({}))) as OperationInfo;
          role = body.user?.roleRealm?.alias ?? '';
          return true;
        },
        { timeout: data.pageLoadTimeoutMs },
      );
      const list = this.page.waitForResponse(
        async (response) => {
          if (
            response.request().method() !== 'GET' ||
            !isApiPath(response.url(), data.api.list) ||
            !response.ok()
          )
            return false;
          const body = (await response.json().catch(() => ({}))) as { records?: FirmwareRecord[] };
          records = body.records ?? [];
          return true;
        },
        { timeout: data.pageLoadTimeoutMs },
      );
      await Promise.all([info, list]);
      await this.waitForListRows(records ?? []);
      return role ?? '';
    });
  }

  /**
   * Читает версию нового файла с экрана: наибольшая версия в строках списка AUTO AGENT 3
   * (сортировка по убыванию версии) плюс один.
   * @returns Номер версии.
   */
  async readNextVersion(): Promise<number> {
    const texts =
      await test.step(`Прочитать версии прошивок на экране [вкладка=${data.texts.aa3TabName}]`, () =>
        this.firmwareRows.locator('.firmware-number-name').allInnerTexts());
    const versions = texts.map((text) => Number(text.trim()));
    if (!versions.length || versions.some((version) => !Number.isSafeInteger(version)))
      throw new Error(`Неожиданные версии прошивок AUTO AGENT 3: ${texts.join(', ')}`);
    return Math.max(...versions) + 1;
  }

  /**
   * Preconditions: вход сотрудником поддержки на страницу "Firmware Versions" (вкладка
   * AUTO AGENT 3), проверка роли adminEmployeeFull и версия нового файла с экрана.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    const role = await this.openSortedListAndReadRole();
    if (role !== data.supportRole)
      throw new Error(
        `Роль аккаунта ${this.account.envName} ${role}, ожидалась ${data.supportRole}`,
      );
    this.nextVersion = await this.readNextVersion();
  }

  /**
   * Открывает мастер кнопкой "Add firmware" и дожидается шага загрузки файла
   * (клик в первые мс после отрисовки кнопки теряется — повторяется).
   */
  async openAddFirmwareWizard(): Promise<void> {
    await test.step(`Открыть мастер Add firmware [шаг=${data.wizardSteps.upload.source}]`, () =>
      expect(async () => {
        if (!(await this.wizardModal.isVisible()))
          await this.addFirmwareButton.click({ timeout: data.clickResultTimeoutMs });
        await expect(this.activeStep).toContainText(data.wizardSteps.upload, {
          timeout: data.clickResultTimeoutMs,
        });
      }).toPass({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Загружает файл прошивки с версией больше последней. Если другой вариант занял версию раньше
   * (подсказка ошибки вместо версии файла), удаляет файл и повторяет с версией на
   * data.uploadVersionStep больше.
   */
  async selectFirmwareFile(): Promise<void> {
    for (let attempt = 1; attempt <= data.uploadAttempts; attempt++) {
      const version = this.nextVersion + (attempt - 1) * data.uploadVersionStep;
      const checked = this.waitForApi(data.api.version);
      await test.step(`Выбрать файл прошивки [файл=${data.file.name}, версия=${version}]`, () =>
        this.fileInput.setInputFiles(buildFirmwareFile(version)));
      await checked;
      await this.waitFor(this.versionTip.or(this.validationTip).first());
      if (!(await this.validationTip.isVisible())) {
        await this.checkTextContains(this.versionTip, formatFirmwareVersion(version));
        return;
      }
      // Повтор только при гонке версий с другим вариантом; иная ошибка проверки файла — сразу сбой.
      const tip = (await this.validationTip.textContent())?.trim() ?? '';
      if (!data.texts.versionNotGreater.test(tip))
        throw new Error(`Файл прошивки не принят: ${tip}`);
      await this.click(this.removeFileIcon);
      await this.waitFor(this.validationTip, 'hidden');
    }
    throw new Error(`Файл прошивки не принят за ${data.uploadAttempts} попытки`);
  }

  /**
   * Нажимает кнопку шага мастера, пока не откроется следующий шаг (клики сразу после
   * отрисовки кнопки теряются). Кнопка нажимается только на исходном шаге.
   * @param from Заголовок исходного шага.
   * @param to Заголовок следующего шага.
   */
  async submitWizardStep(from: RegExp, to: RegExp): Promise<void> {
    await test.step(`Нажать Next мастера Add firmware [шаг=${to.source}]`, () =>
      expect(async () => {
        if (from.test(await this.activeStep.innerText()))
          await this.findStepButton(data.texts.next).click({ timeout: data.clickResultTimeoutMs });
        await expect(this.activeStep).toContainText(to, { timeout: data.clickResultTimeoutMs });
      }).toPass({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Подтверждает мастер кнопкой "Confirm": повторяет потерянный клик, пока не отправлен
   * POST /api/admin/Firmware, дожидается созданной записи и перезагрузки списка приложением.
   * @returns Созданная запись и её запись в перезагруженном приложением списке (если есть).
   */
  async confirmWizard(): Promise<AddedFirmware> {
    let sent = false;
    const created = this.waitForApi(data.api.create, 'POST');
    const reloaded = created.then(() => this.waitForApi(data.api.list));
    reloaded.catch(() => undefined);
    /**
     * Отмечает отправку запроса создания прошивки.
     * @param request Отправленный запрос страницы.
     */
    const recordSent = (request: Request): void => {
      if (isCreateRequest(request)) sent = true;
    };
    this.page.on('request', recordSent);
    try {
      await test.step(`Нажать Confirm мастера Add firmware [api=${data.api.create}]`, () =>
        expect(async () => {
          if (!sent)
            await this.findStepButton(data.texts.confirm).click({
              timeout: data.clickResultTimeoutMs,
            });
          await expect.poll(() => sent, { timeout: data.clickResultTimeoutMs }).toBe(true);
        }).toPass({ timeout: data.pageLoadTimeoutMs }));
    } finally {
      this.page.off('request', recordSent);
    }
    const response = await test.step(`Дождаться создания прошивки [api=${data.api.create}]`, () =>
      created);
    if (!response.ok()) throw new Error(`Прошивка не создана: HTTP ${response.status()}`);
    const record = (await response.json()) as FirmwareRecord;
    const records = await this.readListResponse(reloaded);
    await this.waitForListRows(records);
    await this.waitFor(this.wizardModal, 'detached');
    return { created: record, listed: records.find(({ id }) => id === record.id) };
  }

  /**
   * Шаги 1–6: открывает мастер, загружает файл, вводит ключ, выбирает Auto Agent 3, нажимает Next
   * и завершает мастер (тип Public, комментарии и примечания — по умолчанию).
   * @returns Созданная запись прошивки и её запись в списке приложения.
   */
  async addFirmware(): Promise<AddedFirmware> {
    const steps = data.wizardSteps;
    // Шаг 1: нажать "Add firmware".
    await this.waitForClickDelay();
    await this.openAddFirmwareWizard();
    // Шаг 2: загрузить файл прошивки.
    await this.selectFirmwareFile();
    // Шаг 3: ввести "FIRMWARE KEY".
    await this.fill(this.firmwareKeyInput, data.firmwareKey);
    // Шаг 4: выбрать Auto Agent 3 в "HARDWARE TYPE".
    await this.click(this.hardwareTypeRadio);
    await this.checkClass(this.hardwareTypeDot, data.texts.checkedClass);
    // Шаг 5: нажать "Next".
    await this.submitWizardStep(steps.upload, steps.type);
    // Шаг 6: завершить добавление.
    await this.submitWizardStep(steps.type, steps.comments);
    await this.submitWizardStep(steps.comments, steps.notes);
    await this.submitWizardStep(steps.notes, steps.confirm);
    return this.confirmWizard();
  }

  /**
   * Нажимает строку прошивки, пока боковая панель не покажет её ключ
   * (первые клики после загрузки списка теряются).
   * @param version Номер версии прошивки.
   */
  async openFirmwarePanel(version: string): Promise<void> {
    await test.step(`Открыть боковую панель прошивки [версия=${version}]`, () =>
      expect(async () => {
        await this.findFirmwareRow(version).click({ timeout: data.clickResultTimeoutMs });
        await expect(this.firmwareDetails).toContainText(version, {
          timeout: data.clickResultTimeoutMs,
        });
      }).toPass({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Читает результат 6.1: активную вкладку и её адрес, наличие строки, "Firmware key" боковой
   * панели и запись в списке, который приложение перезагрузило после создания.
   * @param added Созданная запись прошивки и её запись в списке приложения.
   * @returns Отображение новой прошивки.
   */
  async readAddedFirmware({ created, listed }: AddedFirmware): Promise<AddedFirmwareView> {
    const version = String(created.versionNumber);
    const tabText =
      await test.step(`Прочитать активную вкладку [вкладка=${data.texts.aa3TabName}]`, async () =>
        (await this.activeTab.innerText()).trim());
    const tabHardwareType =
      await test.step(`Прочитать тип устройства из адреса вкладки [адрес=${data.firmwareUrl.source}]`, () =>
        Number(data.tabHardwareTypeUrl.exec(this.page.url())?.[1] ?? Number.NaN));
    const rowVisible = await test.step(`Прочитать строку новой прошивки [версия=${version}]`, () =>
      this.findFirmwareRow(version)
        .waitFor({ timeout: data.pageLoadTimeoutMs })
        .then(
          () => true,
          () => false,
        ));
    let panelKey = '';
    if (rowVisible) {
      await this.openFirmwarePanel(version);
      panelKey = await test.step(`Прочитать ключ прошивки в панели [id=${created.id}]`, async () =>
        (await this.panelFirmwareKey.innerText()).trim());
    }
    return {
      tab: data.texts.aa3Tab.test(tabText) ? data.texts.aa3TabName : tabText,
      tabHardwareType,
      rowVisible,
      panelKey,
      listKey: listed?.key ?? null,
      listHardwareVersion: listed?.hardwareVersion ?? Number.NaN,
    };
  }

  /**
   * Проверяет пункт 6.1: новая прошивка есть в списке AUTO AGENT 3 с ключом "AA-901373 key".
   * @param actual Отображение новой прошивки.
   * @param expected Ожидаемые значения.
   * @param expectedResult Текст пункта 6.1.
   */
  async checkAddedFirmware(
    actual: AddedFirmwareView,
    expected: AddedFirmwareView,
    expectedResult: string,
  ): Promise<void> {
    await this.checkDeepEqual(
      actual,
      expected,
      '6.1 Новая прошивка в списке AUTO AGENT 3, её боковой панели и списке приложения',
      expectedResult,
    );
  }

  /**
   * Сценарий AA-901373-001: сотрудник поддержки добавляет прошивку Auto Agent 3 мастером
   * "Add firmware" с ключом "AA-901373 key", и она появляется в списке AUTO AGENT 3.
   * @param fixtures Сессия сотрудника поддержки и текст ожидаемого результата 6.1.
   */
  static async checkAddFirmwareLikeAdmin({
    supportAddFirmwarePage: page,
    expectedResult,
  }: SupportAddFirmwareFixtures): Promise<void> {
    // Шаги 1–6: добавить прошивку мастером "Add firmware".
    const created = await page.addFirmware();
    const actual = await page.readAddedFirmware(created);
    // 6.1: созданная запись в списке с переданными значениями.
    await page.checkAddedFirmware(
      actual,
      {
        tab: data.texts.aa3TabName,
        tabHardwareType: data.hardwareType,
        rowVisible: true,
        panelKey: data.firmwareKey,
        listKey: data.firmwareKey,
        listHardwareVersion: data.hardwareType,
      },
      expectedResult,
    );
  }
}
