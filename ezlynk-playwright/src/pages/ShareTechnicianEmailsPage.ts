import { test, type Locator, type Response } from '@playwright/test';
import { SHARE_TECHNICIAN_EMAILS as data } from '../testdata/shareTechnicianEmails.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileFolderShareOptionPage } from './EcuProfileFolderShareOptionPage.w7.js';

type ShareTechnicianEmailsFixtures = Parameters<
  Parameters<typeof import('../testdata/shareTechnicianEmailsFixtures.js').test>[2]
>[0];

/** Порция ответа списка "SHARED BY ME". */
type SharedByMeBody = { countTotal?: number; records?: { companyEmail?: string }[] };

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Приводит Email к виду для сравнения: без пробелов вокруг и в нижнем регистре.
 * @param email Email из ответа стенда или из дропдауна.
 * @returns Нормализованный Email.
 */
function formatEmailKey(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Маскирует Email для отчёта: значения из .env в отчёт не попадают.
 * @param email Нормализованный Email.
 * @param techBEmail Нормализованный Email техника B.
 * @returns "TECH_B_EMAIL" для техника B, иначе только plus-метка адреса.
 */
function formatMaskedEmail(email: string, techBEmail: string): string {
  if (email === techBEmail) return 'TECH_B_EMAIL';
  const [local = '', domain = ''] = email.split('@');
  const tag = local.includes('+') ? local.slice(local.indexOf('+')) : '';
  return `${local.charAt(0)}***${tag}@${domain ? '***' : ''}`;
}

/**
 * Корневая папка Cal ID F_SUPERDUTY_1112_67LCA техника A, меню 3dot папки "AAT-REAL Target folder",
 * шаг "1. CHOOSE TECHNICIAN" визарда "NEW SHARE" и страница "Sharing To Techs" для записи Email.
 */
export class ShareTechnicianEmailsPage extends EcuProfileFolderShareOptionPage {
  /** Email техников из "SHARED BY ME", записанные перед шагом 1 (нормализованные). */
  private recordedEmails: string[] = [];

  /**
   * Находит визард "NEW SHARE".
   * @returns Локатор содержимого визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок визарда.
   * @returns Локатор заголовка.
   */
  get wizardTitle(): Locator {
    return this.wizard.locator('app-modal-title .title');
  }

  /**
   * Находит активную хлебную крошку шага визарда.
   * @returns Локатор активного шага.
   */
  get activeBreadcrumb(): Locator {
    return this.wizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator('input[placeholder="Enter technician email"]');
  }

  /**
   * Находит пункты открытого autocomplete-дропдауна поля Email.
   * @returns Локатор пунктов дропдауна.
   */
  get suggestionItems(): Locator {
    return this.wizard.locator('app-dropdown-items-container.open app-dropdown-item');
  }

  /**
   * Находит кнопку подтверждения окна "CANCEL SHARING".
   * @returns Локатор кнопки "Yes".
   */
  get cancelConfirmButton(): Locator {
    return this.page
      .locator('app-confirm-modal app-button')
      .filter({ hasText: buildExactText(data.cancelConfirmButton) });
  }

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Проверяет, что ответ — успешный GET указанного пути API.
   * @param response Ответ браузера.
   * @param pathname Путь API.
   * @returns true для успешного GET этого пути.
   */
  isGetResponse(response: Response, pathname: string): boolean {
    return (
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === pathname &&
      response.ok()
    );
  }

  /**
   * Прокручивает таблицу вниз, чтобы список догрузил следующую порцию.
   * @param rows Строки прокручиваемой таблицы.
   */
  async scrollTableDown(rows: Locator): Promise<void> {
    await rows.last().scrollIntoViewIfNeeded();
    await this.page.mouse.wheel(0, 2000);
    await this.page.evaluate(() => document.body.scrollTo(0, document.body.scrollHeight));
  }

  /**
   * Открывает "Sharing To Techs" (вкладка "SHARED BY ME") и записывает Email всех техников списка,
   * догружая порции прокруткой. Отсутствие техника B в списке — невыполненное предусловие.
   */
  async recordSharedByMeEmails(): Promise<void> {
    const bodies: Promise<SharedByMeBody>[] = [];
    /**
     * Запоминает порцию списка "SHARED BY ME".
     * @param response Ответ браузера.
     */
    const collectSharedByMe = (response: Response): void => {
      if (!this.isGetResponse(response, data.api.sharedByMe)) return;
      const body = response.json() as Promise<SharedByMeBody>;
      body.catch(() => undefined);
      bodies.push(body);
    };
    this.page.on('response', collectSharedByMe);
    try {
      await this.openRoute(data.routes.sharedByMe);
      const rows = this.page.locator('.technician-email');
      await test.step(`Прочитать Email техников списка [путь=${data.api.sharedByMe}]`, async () => {
        await expect(async () => {
          const loaded = await Promise.all(bodies);
          const total = loaded[0]?.countTotal;
          const records = loaded.flatMap((body) => body.records ?? []);
          if (total !== undefined && records.length < total) await this.scrollTableDown(rows);
          expect(total, 'Список SHARED BY ME загружен').toBeDefined();
          expect(records.length, 'Загружены все строки SHARED BY ME').toBeGreaterThanOrEqual(
            total ?? Number.MAX_SAFE_INTEGER,
          );
        }).toPass({ timeout: data.loadTimeoutMs });
      });
    } finally {
      this.page.off('response', collectSharedByMe);
    }
    const loaded = await Promise.all(bodies);
    const emails = loaded
      .flatMap((body) => body.records ?? [])
      .map((record) => formatEmailKey(record.companyEmail ?? ''))
      .filter(Boolean);
    this.recordedEmails = [...new Set(emails)];
    if (!this.recordedEmails.includes(formatEmailKey(data.readEnv('TECH_B_EMAIL'))))
      throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME техника A');
  }

  /**
   * Возвращается на стартовую страницу — корень Cal ID на вкладке PUBLIC — и прокручивает таблицу,
   * пока не появится строка папки "AAT-REAL Target folder" (список грузится порциями по имени).
   */
  async openStartFolderRow(): Promise<void> {
    const listed = this.page.waitForResponse(
      (response) =>
        this.isGetResponse(response, data.api.publicList) &&
        new URL(response.url()).searchParams.get('folderId') === null,
      { timeout: data.loadTimeoutMs },
    );
    listed.catch(() => undefined);
    await this.openRoute(data.routes.publicRoot);
    await test.step(`Дождаться списка папки [путь=${data.api.publicList}]`, () => listed);
    await this.waitFor(this.newButton);
    const row = this.getFolderRow(data.folderName);
    await test.step(`Прокрутить таблицу до строки папки [папка=${data.folderName}]`, async () => {
      await expect(async () => {
        if (!(await row.isVisible())) await this.scrollTableDown(this.tableRows);
        await expect(row).toBeVisible({ timeout: 3000 });
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, запись Email из "SHARED BY ME", возврат в корень Cal ID.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.recordSharedByMeEmails();
    await this.openStartFolderRow();
  }

  /**
   * Cleanup: закрывает визард "NEW SHARE" без создания шары (Escape → "CANCEL SHARING" → "Yes").
   */
  async closeShareWizard(): Promise<void> {
    if (!(await this.wizard.isVisible())) return;
    await this.page.keyboard.press('Escape');
    await this.click(this.cancelConfirmButton);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Вводит символ в поле "Enter technician email" и дожидается запроса подсказок.
   * @param value Вводимое значение.
   */
  async fillEmailPrefix(value: string): Promise<void> {
    const suggested = this.page.waitForResponse(
      (response) => this.isGetResponse(response, data.api.technicianEmails),
      { timeout: data.loadTimeoutMs },
    );
    suggested.catch(() => undefined);
    await this.fill(this.technicianEmailInput, value);
    await test.step(`Дождаться подсказок Email [путь=${data.api.technicianEmails}]`, () =>
      suggested);
  }

  /**
   * Сценарий AA-900563-001: 3dot папки → "Share with technician" → ввод "g" показывает Email техников
   * из "SHARED BY ME", начинающиеся на "g", включая Email техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechnicianEmailSuggestions({
    emailsPage: page,
    expectedResult,
  }: ShareTechnicianEmailsFixtures): Promise<void> {
    const { expected } = data;
    const techBEmail = formatEmailKey(data.readEnv('TECH_B_EMAIL'));

    // Шаг 1: кнопка 3dot в строке папки.
    const row = page.getFolderRow(data.folderName);
    await page.hover(row);
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.checkVisibility(page.getMenuItem(data.shareOption), expected.menu);

    // Шаг 2: "Share with technician".
    await page.click(page.getMenuItem(data.shareOption));
    await page.checkText(page.wizardTitle, buildExactText(data.wizardTitle), expected.wizard);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(data.technicianStep),
      expected.wizard,
    );

    // Шаг 3: первый символ Email техника B.
    const expectedEmails = page.recordedEmails
      .filter((email) => email.startsWith(data.emailPrefix))
      .sort();
    await page.fillEmailPrefix(data.emailPrefix);
    await page.checkVisibility(page.suggestionItems.first(), expected.suggestions);
    await page.checkElementCount(page.suggestionItems, expectedEmails.length, expected.suggestions);
    const shown = (await page.suggestionItems.allInnerTexts()).map(formatEmailKey).sort();
    await page.checkEqual(
      shown.includes(techBEmail),
      true,
      'Подсказки содержат TECH_B_EMAIL',
      expected.suggestions,
    );
    await page.checkDeepEqual(
      shown.map((email) => formatMaskedEmail(email, techBEmail)),
      expectedEmails.map((email) => formatMaskedEmail(email, techBEmail)),
      'Подсказки = Email из SHARED BY ME на "g"',
      expectedResult,
    );
  }
}
