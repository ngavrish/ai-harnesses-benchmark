import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w7.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ELD_PHONE_NO_AA_EFFECT as data } from '../testdata/eldPhoneNoAaEffect.js';
import { expect } from '../ui/failureEvidence.js';
import { WebPageObject } from './WebPageObject.w7.js';

type EldPhoneNoAaEffectFixtures = Parameters<
  Parameters<typeof import('../testdata/eldPhoneNoAaEffectFixtures.js').test>[2]
>[0];

type RequestSpec = { method: string; path: string };

/** Состояние настроек телефона на странице информации (AA или ELD). */
type PhoneSettings = { phoneDigits: string; displayPhone: boolean };

/**
 * Оставляет в номере телефона только цифры.
 * @param phone Номер в любом формате.
 * @returns Цифры номера по порядку.
 */
function getPhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/**
 * Строит шаблон номера: цифры по порядку, между ними допускается форматирование стенда
 * (пробелы, дефисы, скобки), например "+1 202-555-0111" для "+12025550111".
 * @param phone Номер телефона.
 * @returns Фрагмент регулярного выражения.
 */
function createPhoneFragment(phone: string): string {
  return `\\+?${getPhoneDigits(phone).split('').join('[\\s().-]*')}`;
}

/**
 * Строит шаблон американского номера в любом формате: необязательный код страны +1 и 10 цифр,
 * между которыми допускается форматирование ("+1 202-555-0111", "(202) 555-0111").
 * @param phone Номер телефона с кодом страны 1.
 * @returns Фрагмент регулярного выражения.
 */
function createUsPhoneFragment(phone: string): string {
  const local = getPhoneDigits(phone).slice(-10).split('').join('[\\s().-]*');
  return `(?:\\+?1[\\s().-]*)?\\(?${local}\\b`;
}

/**
 * Страницы кейса AA-900111-001: "Technician App Information" и "Manage Employees" в AA (портал
 * TECHNICIAN) и "Fleet Manager App Information" в ELD (портал FLEET MANAGER) техника A в двух
 * отдельных сессиях, письмо-приглашение эмплои в ящике IMAP.
 */
export class EldPhoneNoAaEffectPage extends WebPageObject {
  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /** Email приглашаемого эмплои (метка прогона и повтора). */
  inviteeEmail = '';

  /** Настройки AA, записанные перед шагом 1. */
  private originalAa?: PhoneSettings;

  /** Настройки ELD, записанные перед шагом 1. */
  private originalEld?: PhoneSettings;

  /** Признак отправленного приглашения: Cleanup удаляет его и письма. */
  private invitationSent = false;

  /**
   * Связывает страницы кейса с сессиями техника A в AA и в ELD.
   * @param aaPage Страница сессии AA (портал TECHNICIAN).
   * @param eldPage Страница отдельной сессии ELD (портал FLEET MANAGER).
   */
  constructor(
    readonly aaPage: Page,
    readonly eldPage: Page,
  ) {
    super();
  }

  /**
   * Находит блок OVERVIEW страницы информации (AA или ELD).
   * @param page Страница сессии.
   * @returns Локатор панели OVERVIEW.
   */
  getOverviewPanel(page: Page): Locator {
    return page
      .locator('app-panel')
      .filter({ has: page.locator('app-panel-header', { hasText: data.texts.overview }) })
      .filter({ has: page.locator('app-pair-key', { hasText: data.texts.phone }) });
  }

  /**
   * Находит пару ключ–значение блока OVERVIEW по названию.
   * @param page Страница сессии.
   * @param key Название поля.
   * @returns Локатор пары.
   */
  getOverviewPair(page: Page, key: string): Locator {
    return this.getOverviewPanel(page)
      .locator('app-pair')
      .filter({ has: page.locator('app-pair-key', { hasText: key }) });
  }

  /**
   * Находит значение "Contact phone" блока OVERVIEW.
   * @param page Страница сессии.
   * @returns Локатор значения.
   */
  getDisplayedPhone(page: Page): Locator {
    return this.getOverviewPair(page, data.texts.phone).locator('app-pair-content');
  }

  /**
   * Находит чекбокс переключателя "Display phone in emails".
   * @param page Страница сессии.
   * @returns Локатор чекбокса.
   */
  getDisplayPhoneCheckbox(page: Page): Locator {
    return this.getOverviewPair(page, data.texts.displayPhone).locator(
      'app-round-switch input[type="checkbox"]',
    );
  }

  /**
   * Находит видимый ползунок переключателя "Display phone in emails".
   * @param page Страница сессии.
   * @returns Локатор ползунка.
   */
  getDisplayPhoneSlider(page: Page): Locator {
    return this.getOverviewPair(page, data.texts.displayPhone).locator('app-round-switch .slider');
  }

  /**
   * Находит кнопку 3dot блока OVERVIEW.
   * @param page Страница сессии.
   * @returns Локатор контекстного меню.
   */
  getOverviewMenuButton(page: Page): Locator {
    return this.getOverviewPanel(page).locator('app-panel-action-bar app-context-menu');
  }

  /**
   * Находит пункт открытого меню 3dot.
   * @param page Страница сессии.
   * @param text Название пункта.
   * @returns Локатор пункта меню.
   */
  getMenuOption(page: Page, text: string): Locator {
    return page.locator('.dropdown-container app-context-menu-item').filter({ hasText: text });
  }

  /**
   * Находит форму редактирования информации: app-company-edit в AA, app-eld-company-edit в ELD.
   * @param page Страница сессии.
   * @returns Локатор формы.
   */
  getEditForm(page: Page): Locator {
    return page.locator('app-company-edit, app-eld-company-edit');
  }

  /**
   * Находит поле "Contact phone" формы редактирования (intl-tel-input).
   * @param page Страница сессии.
   * @returns Локатор поля ввода номера.
   */
  getPhoneInput(page: Page): Locator {
    return this.getEditForm(page).locator('intl-tel-input input[type="tel"]');
  }

  /**
   * Находит кнопку "Save" формы редактирования.
   * @param page Страница сессии.
   * @returns Локатор кнопки.
   */
  getSaveButton(page: Page): Locator {
    return this.getEditForm(page).locator('app-button').filter({ hasText: data.texts.save });
  }

  /**
   * Находит кнопку "Invite employee" страницы Manage Employees.
   * @returns Локатор кнопки.
   */
  get inviteButton(): Locator {
    return this.aaPage
      .locator('app-button-icon.button-invite')
      .filter({ hasText: data.texts.inviteEmployee });
  }

  /**
   * Находит модальное окно "INVITE EMPLOYEE".
   * @returns Локатор окна.
   */
  get inviteModal(): Locator {
    return this.aaPage.locator('app-modal-responsive').filter({
      has: this.aaPage.locator('app-modal-title', { hasText: data.texts.inviteEmployee }),
    });
  }

  /**
   * Находит поле окна приглашения по имени.
   * @param name Атрибут name поля (firstName, lastName, email).
   * @returns Локатор поля.
   */
  getInviteInput(name: string): Locator {
    return this.inviteModal.locator(`input[name="${name}"]`);
  }

  /**
   * Находит кнопку "Send invitation" окна приглашения.
   * @returns Локатор кнопки.
   */
  get sendInvitationButton(): Locator {
    return this.inviteModal.locator('app-button').filter({ hasText: data.texts.sendInvitation });
  }

  /**
   * Находит строку приглашаемого эмплои в таблице Manage Employees.
   * @returns Локатор строки.
   */
  get inviteeRow(): Locator {
    return this.aaPage
      .locator('app-table-body-row')
      .filter({ has: this.aaPage.locator('.email', { hasText: this.inviteeEmail }) });
  }

  /**
   * Находит кнопку подтверждения удаления приглашения в модальном окне.
   * @returns Локатор кнопки.
   */
  get confirmDeleteButton(): Locator {
    return this.aaPage
      .locator('app-modal-responsive app-button')
      .filter({ hasText: data.confirmDeleteButton });
  }

  /**
   * Проверяет, что ответ относится к запросу кейса.
   * @param response Ответ стенда.
   * @param spec Метод и путь запроса.
   * @returns true для ответа на этот запрос.
   */
  isRequest(response: Response, spec: RequestSpec): boolean {
    return (
      response.request().method() === spec.method &&
      new URL(response.url()).pathname.toLowerCase() === spec.path.toLowerCase()
    );
  }

  /**
   * Выполняет действие и дожидается успешного ответа на запрос кейса.
   * @param page Страница сессии.
   * @param spec Метод и путь запроса.
   * @param action Действие, отправляющее запрос.
   */
  async runWithResponse(
    page: Page,
    spec: RequestSpec,
    action: () => Promise<unknown>,
  ): Promise<void> {
    const responsePromise = this.waitForResponse(page, (r: Response) => this.isRequest(r, spec));
    await action();
    const response = await responsePromise;
    if (!response.ok()) {
      throw new Error(`${spec.method} ${spec.path} вернул HTTP ${response.status()}`);
    }
  }

  /**
   * Ждёт отрисовки кнопки и задержки app-button: клик раньше 300 мс после отрисовки теряется.
   * @param button Кнопка app-button.
   */
  async waitForButtonDelay(button: Locator): Promise<void> {
    await this.waitFor(button);
    await test.step(`Дождаться задержки кнопки [локатор=${button}, мс=${data.buttonClickDelayMs}]`, async () => {
      const page = button.page();
      const shownAt = await page.evaluate(() => performance.now());
      await page.waitForFunction(
        (until) => performance.now() >= until,
        shownAt + data.buttonClickDelayMs,
      );
    });
  }

  /**
   * Входит техником A в сессии и выбирает портал ("Access now" нужного блока выбора портала).
   * @param page Страница сессии.
   * @param portalIndex Номер блока: 0 — TECHNICIAN (AA), 1 — FLEET MANAGER (ELD).
   * @param portalPath Начало пути выбранного портала.
   */
  async logIn(page: Page, portalIndex: number, portalPath: RegExp): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await page.addLocatorHandler(page.getByText(data.texts.gotIt, { exact: true }), (button) =>
      button.click(),
    );
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}, портал=${portalIndex}]`, async () => {
      await page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await page.waitForURL(/\/wp\//i, { timeout: data.loginTimeoutMs });
    });
    if (!page.url().includes(data.routes.onboarding)) {
      await test.step(`Открыть выбор портала [путь=${data.routes.onboarding}]`, async () => {
        await page.goto(new URL(data.routes.onboarding, baseUrl).href, {
          timeout: data.loginTimeoutMs,
        });
      });
    }
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(page.locator('a[href*="play.google.com"]').first());
    // У каждого блока есть скрытый дубль "Access now": номер блока считается среди видимых кнопок.
    await this.click(
      page
        .getByText(data.texts.accessNow, { exact: true })
        .filter({ visible: true })
        .nth(portalIndex),
    );
    await test.step(`Дождаться входа в портал [путь=${portalPath}]`, async () => {
      await page.waitForURL(
        (url) => portalPath.test(url.pathname) && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает страницу информации (AA или ELD) и дожидается номера и переключателя.
   * @param page Страница сессии.
   * @param route Путь страницы.
   */
  async openInformation(page: Page, route: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${route}]`, async () => {
      await page.goto(new URL(route, data.credentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
    // Переключатель отрисовывается до загрузки настроек: состояние читается после номера.
    await this.waitFor(this.getDisplayedPhone(page).filter({ hasText: /\d/ }));
    await this.waitFor(this.getDisplayPhoneSlider(page));
  }

  /**
   * Читает телефон и состояние переключателя блока OVERVIEW.
   * @param page Страница сессии.
   * @returns Цифры номера и состояние "Display phone in emails".
   */
  async readSettings(page: Page): Promise<PhoneSettings> {
    return test.step(`Прочитать настройки телефона [поле=${data.texts.phone}, переключатель=${data.texts.displayPhone}]`, async () => ({
      phoneDigits: getPhoneDigits(await this.getDisplayedPhone(page).innerText()),
      displayPhone: await this.getDisplayPhoneCheckbox(page).isChecked(),
    }));
  }

  /**
   * Через 3dot блока OVERVIEW открывает форму редактирования, вводит номер и сохраняет.
   * @param page Страница сессии.
   * @param option Пункт меню ("Edit information" в AA, "Edit company" в ELD).
   * @param save Запрос сохранения.
   * @param phone Номер с кодом страны.
   */
  async saveContactPhone(
    page: Page,
    option: string,
    save: RequestSpec,
    phone: string,
  ): Promise<void> {
    await this.click(this.getOverviewMenuButton(page));
    await this.click(this.getMenuOption(page, option));
    await this.fill(this.getPhoneInput(page), phone);
    await this.waitForButtonDelay(this.getSaveButton(page));
    await this.runWithResponse(page, save, () => this.click(this.getSaveButton(page)));
    await this.checkText(
      this.getDisplayedPhone(page),
      new RegExp(`^\\s*${createPhoneFragment(phone)}\\s*$`),
    );
  }

  /**
   * Переводит переключатель "Display phone in emails" в нужное состояние, если оно другое,
   * и дожидается сохранения на стенде.
   * @param page Страница сессии.
   * @param request Запрос сохранения переключателя.
   * @param enabled Нужное состояние.
   */
  async setDisplayPhone(page: Page, request: RequestSpec, enabled: boolean): Promise<void> {
    const checkbox = this.getDisplayPhoneCheckbox(page);
    if ((await checkbox.isChecked()) !== enabled) {
      await this.runWithResponse(page, request, () => this.click(this.getDisplayPhoneSlider(page)));
    }
    await this.checkCheckbox(checkbox, { not: !enabled });
  }

  /**
   * Preconditions: две сессии техника A (AA и ELD); запись исходных настроек AA, "Contact phone"
   * +12025550111 и включённый "Display phone in emails" в AA; запись исходных настроек ELD
   * и включённый переключатель ELD (чтобы шаг 1 его выключал); номера кейса, оставленные
   * прерванным прогоном, считаются номерами по умолчанию.
   */
  async prepareCase(): Promise<void> {
    this.inviteeEmail = data.buildInviteeEmail();
    await this.logIn(this.aaPage, data.portals.technician, /^\/wp\//);
    await this.openInformation(this.aaPage, data.routes.aaInformation);
    const aa = await this.readSettings(this.aaPage);
    if (aa.phoneDigits === getPhoneDigits(data.aaPhone)) {
      aa.phoneDigits = getPhoneDigits(data.defaultPhones.aa);
    }
    this.originalAa = aa;
    await this.saveContactPhone(
      this.aaPage,
      data.texts.editAaInformation,
      data.api.aaSave,
      data.aaPhone,
    );
    await this.openInformation(this.aaPage, data.routes.aaInformation);
    await this.setDisplayPhone(this.aaPage, data.api.aaDisplayPhone, true);

    await this.logIn(this.eldPage, data.portals.fleetManager, /^\/eld\/wp\//i);
    await this.openInformation(this.eldPage, data.routes.eldInformation);
    const eld = await this.readSettings(this.eldPage);
    if (eld.phoneDigits === getPhoneDigits(data.eldPhone)) {
      eld.phoneDigits = getPhoneDigits(data.defaultPhones.eld);
    }
    this.originalEld = eld;
    await this.setDisplayPhone(this.eldPage, data.api.eldDisplayPhone, true);
  }

  /** Шаг 1: в ELD выключает переключатель отображения телефона и меняет телефон на +12025550112. */
  async updateEldSettings(): Promise<void> {
    await this.setDisplayPhone(this.eldPage, data.api.eldDisplayPhone, false);
    await this.saveContactPhone(
      this.eldPage,
      data.texts.editEldCompany,
      data.api.eldSave,
      data.eldPhone,
    );
    await this.openInformation(this.eldPage, data.routes.eldInformation);
    await this.checkCheckbox(this.getDisplayPhoneCheckbox(this.eldPage), { not: true });
  }

  /** Открывает "Manage Employees" и дожидается списка эмплои и кнопки "Invite employee". */
  async openManageEmployees(): Promise<void> {
    await this.runWithResponse(this.aaPage, data.api.employeeList, () =>
      test.step(`Открыть страницу стенда [путь=${data.routes.manageEmployees}]`, async () => {
        await this.aaPage.goto(
          new URL(data.routes.manageEmployees, data.credentials.baseUrl).href,
          {
            timeout: data.loginTimeoutMs,
          },
        );
      }),
    );
    await this.waitForButtonDelay(this.inviteButton);
  }

  /** Шаг 2: на "Manage Employees" приглашает эмплои "AA-900111" "employee". */
  async sendEmployeeInvitation(): Promise<void> {
    await this.openManageEmployees();
    await this.click(this.inviteButton);
    await this.waitFor(this.getInviteInput('firstName'));
    await this.fill(this.getInviteInput('firstName'), data.invitee.firstName);
    await this.fill(this.getInviteInput('lastName'), data.invitee.lastName);
    await this.fill(this.getInviteInput('email'), this.inviteeEmail, { sensitive: true });
    await this.waitForButtonDelay(this.sendInvitationButton);
    this.invitationSent = true;
    await this.click(this.sendInvitationButton);
    await this.waitFor(this.inviteModal, 'hidden');
  }

  /**
   * Ищет письма-приглашения, адресованные приглашаемому эмплои, за последние сутки.
   * @returns Найденные письма.
   */
  async findInviteMails(): Promise<MailMessage[]> {
    const mails = await this.mailbox.findMails({
      recipient: this.inviteeEmail,
      since: new Date(Date.now() - data.mail.lookbackMs),
    });
    return mails.filter((mail) => data.mail.inviteSubject.test(mail.subject));
  }

  /**
   * Шаг 3: ждёт по IMAP письмо-приглашение и возвращает его видимый текст.
   * @returns Текст последнего письма-приглашения (пустая строка, если письмо не пришло).
   */
  async readInviteMailText(): Promise<string> {
    return test.step(`Дождаться письма-приглашения по IMAP [ожидание_мс=${data.mail.waitMs}]`, async () => {
      let mails: MailMessage[] = [];
      let lastError = '';
      await expect
        .poll(
          async () => {
            try {
              mails = await this.findInviteMails();
            } catch (error) {
              lastError = String(error);
            }
            return mails.length;
          },
          {
            message: `Письмо-приглашение приглашаемому (последняя ошибка IMAP: ${lastError || 'нет'})`,
            timeout: data.mail.waitMs,
            intervals: [data.mail.pollIntervalMs],
          },
        )
        .toBeGreaterThan(0)
        .catch(() => undefined);
      const mail = [...mails].sort((a, b) => b.uid - a.uid)[0];
      if (!mail) return '';
      const text = `${mail.subject}\n${this.convertHtmlToText(mail.html)}\n${mail.text}`;
      await test.info().attach('invite-mail.txt', { body: text, contentType: 'text/plain' });
      return text;
    });
  }

  /**
   * Убирает из HTML письма стили, скрипты и разметку и раскрывает HTML-сущности.
   * @param html HTML письма.
   * @returns Видимый текст письма.
   */
  convertHtmlToText(html: string): string {
    return html
      .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)))
      .replace(/&amp;/gi, '&')
      .replace(/[ \t]+/g, ' ');
  }

  /**
   * Возвращает настройки страницы информации к записанным значениям.
   * @param page Страница сессии.
   * @param route Путь страницы информации.
   * @param original Записанные настройки.
   * @param option Пункт меню редактирования.
   * @param save Запрос сохранения номера.
   * @param display Запрос сохранения переключателя.
   */
  async restoreSettings(
    page: Page,
    route: string,
    original: PhoneSettings | undefined,
    option: string,
    save: RequestSpec,
    display: RequestSpec,
  ): Promise<void> {
    if (!original) return;
    await this.openInformation(page, route);
    if ((await this.readSettings(page)).phoneDigits !== original.phoneDigits) {
      await this.saveContactPhone(page, option, save, `+${original.phoneDigits}`);
      await this.openInformation(page, route);
    }
    await this.setDisplayPhone(page, display, original.displayPhone);
  }

  /** Удаляет приглашение эмплои кейса опцией "Delete invite" меню 3dot, если строка есть. */
  async deleteInvite(): Promise<void> {
    await this.openManageEmployees();
    const row = this.inviteeRow;
    if ((await row.count()) === 0) return;
    await this.click(row.locator('app-context-menu'));
    await this.click(this.getMenuOption(this.aaPage, data.texts.deleteInvite));
    await test.step(`Дождаться удаления или окна подтверждения [кнопка=${data.confirmDeleteButton}]`, async () => {
      await expect
        .poll(async () => (await this.confirmDeleteButton.isVisible()) || (await row.count()) === 0)
        .toBe(true);
    });
    if (await this.confirmDeleteButton.isVisible()) await this.click(this.confirmDeleteButton);
    await this.waitFor(row, 'detached');
  }

  /** Удаляет из ящика письма, адресованные приглашаемому эмплои (ошибки IMAP повторяются). */
  async deleteInviteMails(): Promise<void> {
    await test.step(`Очистить ящик от писем приглашаемого [тайм-аут_мс=${data.cleanupTimeoutMs}]`, async () => {
      await expect(async () => {
        await this.mailbox.deleteMails(
          await this.mailbox.findMails({
            recipient: this.inviteeEmail,
            since: new Date(Date.now() - data.mail.lookbackMs),
          }),
        );
      }).toPass({ timeout: data.cleanupTimeoutMs });
    });
  }

  /**
   * Cleanup: возвращает телефон и переключатель в ELD и в AA, удаляет приглашение
   * ("Delete invite") и письма приглашаемому.
   */
  async cleanUp(): Promise<void> {
    await cleanUpAll([
      () =>
        this.restoreSettings(
          this.eldPage,
          data.routes.eldInformation,
          this.originalEld,
          data.texts.editEldCompany,
          data.api.eldSave,
          data.api.eldDisplayPhone,
        ),
      () =>
        this.restoreSettings(
          this.aaPage,
          data.routes.aaInformation,
          this.originalAa,
          data.texts.editAaInformation,
          data.api.aaSave,
          data.api.aaDisplayPhone,
        ),
      async () => {
        if (this.invitationSent) await this.deleteInvite();
      },
      async () => {
        if (this.invitationSent) await this.deleteInviteMails();
      },
    ]);
  }

  /**
   * Сценарий AA-900111-001: изменение телефона и переключателя в ELD не меняет "Contact phone"
   * и "Display phone in emails" в AA, а письмо-приглашение эмплои показывает телефон AA.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEldChangesKeepAaSettings({
    eldPhoneNoAaEffectPage: caseFlow,
    expectedResult,
  }: EldPhoneNoAaEffectFixtures): Promise<void> {
    // Шаг 1: в ELD выключить переключатель и заменить телефон на +12025550112.
    await caseFlow.updateEldSettings();
    // Шаг 2: приглашение эмплои на "Manage Employees".
    await caseFlow.sendEmployeeInvitation();
    // Шаг 3: письмо-приглашение в ящике.
    const mailText = await caseFlow.readInviteMailText();
    // Шаг 4: "Technician App Information" в AA.
    await caseFlow.openInformation(caseFlow.aaPage, data.routes.aaInformation);
    await caseFlow.checkCheckbox(
      caseFlow.getDisplayPhoneCheckbox(caseFlow.aaPage),
      {},
      data.expected.displayPhone,
    );
    await caseFlow.checkText(
      caseFlow.getDisplayedPhone(caseFlow.aaPage),
      new RegExp(`^\\s*${createPhoneFragment(data.aaPhone)}\\s*$`),
      data.expected.phone,
    );
    await caseFlow.checkPatternAbsent(
      mailText,
      new RegExp(createUsPhoneFragment(data.eldPhone)),
      '4.1 Телефон ELD в письме-приглашении',
      data.expected.mailNoEldPhone,
    );
    await caseFlow.checkPattern(
      mailText,
      new RegExp(`${data.mail.callPhrase}${createUsPhoneFragment(data.aaPhone)}`, 'i'),
      '4.1 Телефон AA в письме-приглашении',
      expectedResult,
    );
  }
}
