import { test, type Locator } from '@playwright/test';
import { RECOVERY_PHONE_NOTIFICATION as data } from '../testdata/recoveryPhoneNotification.js';
import { ProfileAvatarUploadPage } from './ProfileAvatarUploadPage.js';

type RecoveryPhoneNotificationFixtures = Parameters<
  Parameters<typeof import('../testdata/recoveryPhoneNotificationFixtures.js').test>[2]
>[0];

/** Наблюдаемое уведомление "Recovery phone number" панели "Notifications". */
type NotificationState = { title: string; message: string; shownAt: Date };

/** Миллисекунд в сутках. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Разбирает дату уведомления вида "09/22/2026 11:46 AM" (местное время браузера).
 * @param text Дата из подзаголовка уведомления.
 * @returns Момент показа уведомления.
 */
function parseNotificationDate(text: string): Date {
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{1,2}):(\d{2}) (AM|PM)$/u.exec(text.trim());
  if (!match) throw new Error(`Неизвестный формат даты уведомления: ${text}`);
  const [, month, day, year, hour, minute, half] = match;
  const hours = (Number(hour) % 12) + (half === 'PM' ? 12 : 0);
  return new Date(Number(year), Number(month) - 1, Number(day), hours, Number(minute));
}

/**
 * Экран "Login Information" и панель "Notifications" портала техника кейса AA-901017-001:
 * строка "Recovery phone", выход и повторный вход с выбором портала "Access now".
 */
export class RecoveryPhoneNotificationPage extends ProfileAvatarUploadPage {
  /**
   * Находит значение строки "Recovery phone" на "Login Information".
   * @returns Локатор содержимого строки.
   */
  get recoveryPhoneValue(): Locator {
    return this.page
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key.user-recovery-phone-label') })
      .locator('app-pair-content');
  }

  /**
   * Находит ссылку "Add recovery phone" в строке "Recovery phone".
   * @returns Локатор ссылки.
   */
  get addRecoveryPhoneLink(): Locator {
    return this.recoveryPhoneValue.locator('.user-recovery-phone-button');
  }

  /**
   * Находит пункт "Log out" открытого меню пользователя.
   * @returns Локатор пункта меню.
   */
  get logOutMenuItem(): Locator {
    return this.page
      .locator('app-user-profile-dropdown-menu a, app-user-profile-dropdown-menu li')
      .filter({ hasText: data.texts.logOut })
      .first();
  }

  /**
   * Находит уведомление "Recovery phone number" панели "Notifications".
   * @returns Локатор уведомления.
   */
  get recoveryPhoneNotification(): Locator {
    return this.page.locator('app-notification-center .notification').filter({
      has: this.page.locator('.notification__title', { hasText: data.texts.notificationTitle }),
    });
  }

  /**
   * Находит кнопку "Access now" портала техника на странице выбора портала.
   * @returns Локатор кнопки.
   */
  get accessNowButton(): Locator {
    return this.page.getByText(data.texts.accessNow, { exact: true }).first();
  }

  /**
   * Читает recovery phone учётки из данных пользователя портала.
   * @returns Номер телефона или null, если он не заполнен.
   */
  async readRecoveryPhoneNumber(): Promise<string | null> {
    return test.step(`Прочитать recovery phone учётки [запрос=${data.applicationInfoPath}]`, async () => {
      const url = new URL(data.applicationInfoPath, data.credentials.baseUrl).toString();
      const response = await this.page.request.get(url, { timeout: data.loginTimeoutMs });
      if (!response.ok()) throw new Error(`Данные пользователя: HTTP ${response.status()}`);
      const body = (await response.json()) as { user?: { phoneNumber?: string | null } };
      return body.user?.phoneNumber ?? null;
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, "Login info" из меню пользователя, recovery phone не заполнен.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openLoginInfo();
    const phone = await this.readRecoveryPhoneNumber();
    if (phone !== null) throw new Error('Preconditions: у техника A заполнен "Recovery phone"');
  }

  /**
   * Шаг 1: читает строку "Recovery phone" на "Login Information".
   * @returns Текст строки и видимость ссылки "Add recovery phone".
   */
  async readRecoveryPhoneRow(): Promise<{ text: string; addLinkShown: boolean }> {
    await this.waitFor(this.recoveryPhoneValue);
    return {
      text: (await this.recoveryPhoneValue.innerText()).trim(),
      addLinkShown: await this.addRecoveryPhoneLink.isVisible(),
    };
  }

  /**
   * Шаги 2 и 5: выходит из AA web через меню пользователя и дожидается страницы входа.
   */
  async logOut(): Promise<void> {
    await this.click(this.userMenuButton);
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Шаги 3 и 5: входит снова как при новом визите — без cookie прошлого входа (в нём сохранён
   * выбранный портал, и выбор портала не открылся бы) — и дожидается выбора портала.
   */
  async logInAgain(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Очистить cookie прошлого входа [учётная_запись=${'TECH_A_EMAIL'}]`, () =>
      this.page.context().clearCookies());
    await test.step(`Открыть форму входа [путь=${data.routes.login}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.onboarding), {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Шаг 4: выбирает портал "TECHNICIAN" кнопкой "Access now" и дожидается загрузки портала.
   */
  async selectTechnicianPortal(): Promise<void> {
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForPortalChooser(this.page);
    await this.click(this.accessNowButton);
    await test.step(`Дождаться портала техника [путь=${data.routes.customers}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.customers), {
        timeout: data.loginTimeoutMs,
        waitUntil: 'commit',
      });
      await this.page
        .locator('body.global-loading')
        .waitFor({ state: 'detached', timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Читает уведомление "Recovery phone number" панели "Notifications".
   * @returns Заголовок, текст и дата показа уведомления.
   */
  async readRecoveryPhoneNotification(): Promise<NotificationState> {
    const notification = this.recoveryPhoneNotification;
    await test.step(`Дождаться уведомления [заголовок=${data.texts.notificationTitle}]`, async () => {
      await notification.waitFor({ timeout: data.loginTimeoutMs });
    });
    const title = await notification.locator('.notification__title').innerText();
    const message = await notification.locator('.notification__message').innerText();
    const date = await notification.locator('.notification__subtitle').innerText();
    return { title: title.trim(), message: message.trim(), shownAt: parseNotificationDate(date) };
  }

  /**
   * Сценарий AA-901017-001: ссылка "Add recovery phone", уведомление после входа и его повтор через 7 дней.
   * @param fixtures Подготовленный экран "Login Information" и текст ожидаемого результата 5.1.
   */
  static async checkRecoveryPhoneNotification({
    recoveryPhoneNotificationPage: page,
    expectedResult,
  }: RecoveryPhoneNotificationFixtures): Promise<void> {
    // Шаг 1: строка "Recovery phone" на "Login Information".
    const row = await page.readRecoveryPhoneRow();
    // 1.1: в строке есть ссылка "Add recovery phone".
    await page.checkDeepEqual(
      row,
      { text: data.texts.addRecoveryPhone, addLinkShown: true },
      `1.1 Ссылка "${data.texts.addRecoveryPhone}" в строке "Recovery phone"`,
    );
    // Шаг 2: выйти из AA web.
    await page.logOut();
    // Шаг 3: войти снова.
    await page.logInAgain();
    // Шаг 4: портал "TECHNICIAN" ("Access now").
    await page.selectTechnicianPortal();
    // 4.1: уведомление о незаполненном "Recovery phone".
    const first = await page.readRecoveryPhoneNotification();
    await page.checkDeepEqual(
      {
        title: first.title,
        aboutRecoveryPhone: first.message.includes(data.texts.notificationMessage),
      },
      { title: data.texts.notificationTitle, aboutRecoveryPhone: true },
      `4.1 Уведомление "${data.texts.notificationTitle}" после входа и выбора портала`,
    );
    // Шаг 5: войти снова через 7 дней — вход на 7+ дней позже первого показа уведомления.
    await page.logOut();
    await page.logInAgain();
    await page.selectTechnicianPortal();
    const repeated = await page.readRecoveryPhoneNotification();
    const daysSinceFirstShown = Math.floor((Date.now() - repeated.shownAt.getTime()) / DAY_MS);
    // 5.1: уведомление показывается повторно (вход не раньше чем через 7 дней после первого показа).
    await page.checkDeepEqual(
      {
        title: repeated.title,
        aboutRecoveryPhone: repeated.message.includes(data.texts.notificationMessage),
        shownAgainAfterRepeatDays: daysSinceFirstShown >= data.repeatDays,
      },
      {
        title: data.texts.notificationTitle,
        aboutRecoveryPhone: true,
        shownAgainAfterRepeatDays: true,
      },
      `5.1 Уведомление "${data.texts.notificationTitle}" при входе через ${data.repeatDays} дней`,
      expectedResult,
    );
  }
}
