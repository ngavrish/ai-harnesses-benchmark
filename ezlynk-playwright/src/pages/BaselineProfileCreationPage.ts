import { test, type Browser, type Download, type Locator, type Page } from '@playwright/test';
import { BASELINE_PROFILE_CREATION as data } from '../testdata/baselineProfileCreation.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.js';
import { WebPageObject } from './WebPageObject.js';
import { expect } from '../ui/failureEvidence.js';

/** Ожидание заголовка страницы профиля после загрузки его данных. */
const TITLE_TIMEOUT_MS = 60000;

type BaselineProfileCreationFixtures = Parameters<
  Parameters<typeof import('../testdata/baselineProfileCreationFixtures.js').test>[2]
>[0];

type BinaryKind = keyof typeof data.binaries;

/** Запись списка Baseline-профилей Cal ID из API. */
type BaselineRecord = { id: number; name: string };

/** Файл для загрузки в мастер. */
type BinaryFile = { name: string; mimeType: string; buffer: Buffer };

/**
 * Читает содержимое скачанного файла, не дольше заданного времени.
 * @param download Скачивание браузера.
 * @param timeoutMs Сколько ждать окончания скачивания.
 * @returns Содержимое файла.
 */
async function readDownloadBuffer(download: Download, timeoutMs: number): Promise<Buffer> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Скачивание не завершилось за ${timeoutMs} мс`)),
      timeoutMs,
    );
  });
  const read = (async () => {
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
    return Buffer.concat(chunks);
  })();
  try {
    return await Promise.race([read, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Страница Cal ID администратора ("Baselines & Configurations") и мастер "Add Baseline profile". */
export class BaselineProfileCreationPage extends WebPageObject {
  /** Бинарные файлы профиля "AAT-REAL ECMTCM 1", скачанные техником A. */
  private readonly files = new Map<BinaryKind, BinaryFile>();

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   * @param browser Браузер для отдельного контекста техника A.
   * @param profileName Имя Baseline-профиля, который создаёт и удаляет кейс.
   */
  constructor(
    readonly page: Page,
    private readonly browser: Browser,
    readonly profileName: string = data.profileName,
  ) {
    super();
  }

  /**
   * Находит хлебные крошки страницы Cal ID.
   * @returns Локатор названий крошек.
   */
  get breadcrumbs(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item .item-title');
  }

  /**
   * Находит кнопку "Add Baseline profile".
   * @returns Локатор кнопки.
   */
  get addBaselineButton(): Locator {
    return this.page.locator('app-button-icon').filter({ hasText: data.addButtonText });
  }

  /**
   * Находит видимый шаг мастера.
   * @returns Локатор текущего шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага мастера.
   * @returns Локатор заголовка шага.
   */
  get wizardStepTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит поле имени профиля на шаге 1.
   * @returns Локатор поля имени.
   */
  get nameInput(): Locator {
    return this.wizardStep.locator('input[name="name"]');
  }

  /**
   * Находит кнопку видимого шага мастера по тексту.
   * @param text Текст кнопки: Next или Submit.
   * @returns Локатор кнопки.
   */
  getWizardButton(text: 'Next' | 'Submit'): Locator {
    return this.wizardStep
      .locator('app-modal-footer app-button')
      .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
  }

  /**
   * Находит поле выбора файла на шаге 2.
   * @param kind ECM или TCM.
   * @returns Локатор поля файла.
   */
  getFileInput(kind: BinaryKind): Locator {
    return this.wizardStep.locator(`.${kind}-file input[type="file"]`);
  }

  /**
   * Находит строки раздела "BASELINE PROFILES".
   * @returns Локатор названий профилей.
   */
  get profileTitles(): Locator {
    return this.page.locator('app-list.baseline-profiles .baseline-profiles__item-title');
  }

  /**
   * Находит строку профиля кейса в разделе "BASELINE PROFILES".
   * @returns Локатор названия профиля.
   */
  get caseProfileTitle(): Locator {
    return this.profileTitles.filter({
      hasText: new RegExp(`^\\s*${this.profileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`),
    });
  }

  /**
   * Находит окно "REQUEST NOT COMPLETED".
   * @returns Локатор заголовка окна.
   */
  get requestNotCompleted(): Locator {
    return this.page.locator('app-modal-title').filter({ hasText: data.requestNotCompleted });
  }

  /**
   * Выполняет вход администратором.
   */
  async logIn(): Promise<void> {
    let lastError: unknown;
    // Стенд иногда зависает на "/" со спиннером после "Log in": открываем стенд заново.
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      try {
        await this.submitLoginForm(attempt);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  /**
   * Открывает стенд и, если сессии ещё нет, входит администратором через форму.
   * @param attempt Номер попытки входа.
   */
  async submitLoginForm(attempt: number): Promise<void> {
    const { baseUrl, adminEmail, adminPassword } = data.credentials;
    const emailInput = this.page.locator('input[name="email"]');
    const opened =
      await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}, попытка=${attempt}]`, async () => {
        await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs, waitUntil: 'commit' });
        const form = emailInput.waitFor({ timeout: data.loginTimeoutMs }).then(() => 'form');
        const portal = this.page
          .waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs, waitUntil: 'commit' })
          .then(() => 'portal');
        form.catch(() => undefined);
        portal.catch(() => undefined);
        return Promise.race([form, portal]);
      });
    if (opened === 'portal') return;
    await this.fill(emailInput, adminEmail, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), adminPassword, {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает страницу Cal ID и читает список Baseline-профилей из ответа API.
   * @returns Записи списка профилей.
   */
  async openCalIdPage(): Promise<BaselineRecord[]> {
    return test.step(`Открыть страницу Cal ID [CalId=${data.calId}]`, async () => {
      // Слушатель — после commit: иначе ловится запрос старого документа, и json() зависает.
      await this.page.goto(new URL(data.routes.calId, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
        waitUntil: 'commit',
      });
      const response = await this.page.waitForResponse(
        (item) =>
          item.request().method() === 'GET' &&
          new URL(item.url()).pathname === data.api.list &&
          item.ok(),
        { timeout: data.loginTimeoutMs },
      );
      const body = (await response.json()) as { records: BaselineRecord[] };
      await this.waitFor(this.addBaselineButton);
      return body.records;
    });
  }

  /**
   * Техник A в отдельном контексте скачивает ECM- и TCM-файлы профиля "AAT-REAL ECMTCM 1".
   */
  async saveSourceBinaries(): Promise<void> {
    let lastError: unknown;
    // Вход техника иногда зависает на "/" после "Log in" или "Access now": повторяем в новом контексте.
    for (let attempt = 1; attempt <= data.attempts && this.files.size < 2; attempt++) {
      const context = await this.browser.newContext({ acceptDownloads: true });
      try {
        const techPage = new EcuProfileBinaryDownloadPage(await context.newPage());
        await techPage.logIn();
        await techPage.openRoute(data.sourceProfile.route);
        // Заголовок вкладки обновляется после загрузки данных профиля: на медленном стенде позже 10 с.
        const title = new RegExp(`^${data.sourceProfile.name} - `);
        await test.step(`Дождаться заголовка страницы [ожидается=${title}]`, () =>
          expect(techPage.page).toHaveTitle(title, { timeout: TITLE_TIMEOUT_MS }));
        for (const kind of ['ecm', 'tcm'] as const) {
          this.files.set(kind, await this.saveBinary(techPage, kind));
        }
      } catch (error) {
        lastError = error;
        this.files.clear();
      } finally {
        await context.close();
      }
    }
    if (this.files.size < 2) throw lastError;
    const ecm = this.files.get('ecm');
    await this.checkEqual(ecm?.buffer.length, data.binaries.ecm.size, 'Размер ECM-файла');
    await this.checkMinimum(this.files.get('tcm')?.buffer.length ?? 0, 1, 'Размер TCM-файла');
  }

  /**
   * Скачивает один калибровочный файл кнопкой "Download" и подтверждением паролем; повторяет при зависании.
   * @param techPage Страница техника A на вкладке файлов профиля.
   * @param kind ECM или TCM.
   * @returns Файл для загрузки в мастер под именем из кейса.
   */
  async saveBinary(techPage: EcuProfileBinaryDownloadPage, kind: BinaryKind): Promise<BinaryFile> {
    const binary = data.binaries[kind];
    const link = techPage.page
      .locator('app-panel.panel-calibration app-panel-body')
      .filter({ has: techPage.page.locator('app-panel-header', { hasText: binary.block }) })
      .locator('.file-name .download-link');
    let lastError: unknown;
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      await techPage.click(link);
      await techPage.fill(techPage.modalPasswordInput, data.credentials.testPassword, {
        sensitive: true,
      });
      const download = await techPage.confirmDownload(
        data.api.downloadSecret,
        data.downloadTimeoutMs,
      );
      await techPage.waitFor(techPage.modalPasswordInput, 'detached');
      try {
        const buffer =
          await test.step(`Прочитать скачанный файл [файл=${binary.fileName}, попытка=${attempt}]`, () =>
            readDownloadBuffer(download, data.downloadTimeoutMs));
        await techPage.checkPattern(
          download.suggestedFilename(),
          new RegExp(`${binary.fileName.replace('.', '\\.')}$`),
          `Имя скачанного ${kind.toUpperCase()}-файла`,
        );
        return { name: binary.fileName, mimeType: 'application/octet-stream', buffer };
      } catch (error) {
        lastError = error;
        await download.cancel();
      }
    }
    throw lastError;
  }

  /**
   * Выполняет Preconditions: вход администратором, файлы техника A, нет профиля с именем кейса,
   * открыта страница Cal ID.
   */
  async prepareCase(): Promise<void> {
    // Сначала вход администратором: если скачивание упадёт, Cleanup всё равно сможет войти на страницу.
    await this.logIn();
    await this.saveSourceBinaries();
    await this.deleteCaseProfiles();
    await this.openCalIdPage();
    await this.checkDeepEqual(
      (await this.breadcrumbs.allInnerTexts()).map((text) => text.trim()),
      data.breadcrumbs,
      'Хлебные крошки страницы Cal ID',
    );
    await this.checkElementCount(this.caseProfileTitle, 0);
  }

  /**
   * Нажимает кнопку мастера и дожидается следующего шага.
   * @param text Текст кнопки.
   * @param nextTitle Заголовок следующего шага.
   */
  async clickWizardButton(text: 'Next' | 'Submit', nextTitle: RegExp): Promise<void> {
    await this.click(this.getWizardButton(text));
    await this.checkText(this.wizardStepTitle, nextTitle);
  }

  /**
   * Загружает файл на шаге 2 и дожидается его проверки стендом.
   * @param kind ECM или TCM.
   * @param fileName Имя, под которым загрузить файл (по умолчанию — исходное имя из кейса).
   */
  async selectBinary(kind: BinaryKind, fileName?: string): Promise<void> {
    const source = this.files.get(kind);
    if (!source) throw new Error(`Нет скачанного ${kind.toUpperCase()}-файла`);
    const file = fileName ? { ...source, name: fileName } : source;
    const path = kind === 'ecm' ? data.api.validateEcm : data.api.validateTcm;
    let lastError: unknown;
    // Проверка файла стендом иногда идёт дольше тайм-аута метода или зависает: ждём дольше и выбираем файл заново.
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      const validated = this.page.waitForResponse(
        (response) => new URL(response.url()).pathname === path && response.ok(),
        { timeout: data.downloadTimeoutMs },
      );
      validated.catch(() => undefined);
      await test.step(`Выбрать файл [поле=${kind.toUpperCase()}, файл=${file.name}, попытка=${attempt}]`, () =>
        this.getFileInput(kind).setInputFiles(file));
      try {
        await test.step(`Дождаться проверки файла [поле=${kind.toUpperCase()}, попытка=${attempt}]`, () =>
          validated);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  /**
   * Удаляет профиль кейса на его странице: 3dot → "Delete baseline" → "Delete".
   * @param record Запись профиля из списка.
   */
  async deleteProfile(record: BaselineRecord): Promise<void> {
    await test.step(`Открыть страницу профиля [id=${record.id}]`, async () => {
      await this.page.goto(
        new URL(`${data.routes.calId}/${record.id}`, data.credentials.baseUrl).href,
        { timeout: data.loginTimeoutMs },
      );
    });
    await this.click(this.page.locator('app-baseline-profile-context-menu .dropdown-icon'));
    await this.click(
      this.page.locator('app-context-menu-item').filter({ hasText: data.deleteOption }),
    );
    const modalTitle = this.page
      .locator('app-modal-title')
      .filter({ hasText: data.deleteModalTitle });
    await this.waitFor(modalTitle);
    const deleted = this.page
      .waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === `${data.api.delete}${record.id}`,
        { timeout: data.deleteTimeoutMs },
      )
      .then((response) => {
        if (!response.ok()) throw new Error(`DELETE профиля вернул ${response.status()}`);
      });
    const failed = this.requestNotCompleted.waitFor({ timeout: data.deleteTimeoutMs }).then(() => {
      throw new Error('Стенд показал "REQUEST NOT COMPLETED"');
    });
    // Проигравшая гонку ветка не должна стать необработанным отказом; сама гонка всё равно отклоняется.
    deleted.catch(() => undefined);
    failed.catch(() => undefined);
    await this.click(
      this.page.locator('app-modal-footer app-button').filter({ hasText: /^\s*Delete\s*$/ }),
    );
    await test.step(`Дождаться удаления профиля [id=${record.id}]`, () =>
      Promise.race([deleted, failed]));
  }

  /**
   * Удаляет все профили с именем кейса у Cal ID; повторяет при сбое стенда и проверяет, что их нет.
   */
  async deleteCaseProfiles(): Promise<void> {
    for (let attempt = 1; attempt <= data.attempts; attempt++) {
      const leftovers = (await this.openCalIdPage()).filter(
        (record) => record.name === this.profileName,
      );
      if (!leftovers.length) return;
      try {
        for (const record of leftovers) await this.deleteProfile(record);
      } catch (error) {
        if (attempt === data.attempts) throw error;
      }
    }
    const records = await this.openCalIdPage();
    await this.checkUndefined(
      records.find((record) => record.name === this.profileName),
      `Профиль "${this.profileName}" удалён`,
    );
  }

  /**
   * Сценарий AA-901174-001: мастер "Add Baseline profile" и новый профиль в списке Cal ID.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBaselineProfileAdded({
    baselineProfileCreationPage: page,
    expectedResult,
  }: BaselineProfileCreationFixtures): Promise<void> {
    // Шаг 1: "Add Baseline profile".
    await page.click(page.addBaselineButton);
    await page.checkText(page.wizardStepTitle, data.stepTitles.name);
    // Шаг 2: имя профиля.
    await page.fill(page.nameInput, page.profileName);
    // Шаг 3: Next (проверка имени стендом).
    const nameValidated = page.waitForResponse(
      page.page,
      (response) => new URL(response.url()).pathname === data.api.validateName && response.ok(),
    );
    await page.clickWizardButton('Next', data.stepTitles.upload);
    await nameValidated;
    // Шаг 4: ECM и TCM файлы, Next; доступ без изменений, Next.
    await page.selectBinary('ecm');
    await page.selectBinary('tcm');
    await page.clickWizardButton('Next', data.stepTitles.access);
    await page.clickWizardButton('Next', data.stepTitles.description);
    // Шаг 5: Submit.
    const created = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.create &&
        response.ok(),
    );
    await page.click(page.getWizardButton('Submit'));
    await created;
    await page.checkElementCount(page.wizardStep, 0);
    await page.checkUrl(page.page, new RegExp(`${data.routes.calId}$`));
    await page.checkElementCount(page.caseProfileTitle, 1, expectedResult);
  }
}
