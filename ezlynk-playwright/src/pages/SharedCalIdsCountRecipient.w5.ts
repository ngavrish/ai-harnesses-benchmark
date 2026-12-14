import { test, type Locator, type Response } from '@playwright/test';
import { CUSTOMERS_EMPTY_LIST as portalData } from '../testdata/customersEmptyList.w5.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.w5-1.js';
import { GUEST_TECHNICIAN_REGISTRATION as registrationData } from '../testdata/guestTechnicianRegistration.w5-1.js';
import { SHARED_CAL_IDS_COUNT as data } from '../testdata/sharedCalIdsCount.w5-1.js';
import { ShareUsesRecipientTechnician } from './ShareUsesRecipientTechnician.w5.js';

/**
 * Техник B кейса AA-900855-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900855 tech B" (Preconditions).
 */
export class SharedCalIdsCountRecipient extends ShareUsesRecipientTechnician {
  /**
   * Построитель адресов техника B по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" техника B из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }

  /**
   * Находит видимые ссылки магазинов приложений онбординг-страницы: первой в DOM может идти
   * скрытая мобильная ссылка, которая так и не становится видимой.
   * @returns Локатор ссылок.
   */
  override get storeLinks(): Locator {
    return this.page.locator('app-mode-selector .mode-info a[href]:visible');
  }

  /**
   * Открывает страницу стенда по пути, не дожидаясь загрузки всех ресурсов: дальше
   * сценарий ждёт конкретные элементы, а событие load на стенде может не наступить за минуту.
   * @param path Путь страницы.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, shareData.readEnv('WEB_BASE_URL')).href, {
        timeout: portalData.pageLoadTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /**
   * Открывает форму входа без сессии, отправляет Email и пароль и читает код ответа; ответ входа
   * ждётся с таймаутом загрузки страницы: под нагрузкой стенд отвечает дольше метод-таймаута.
   * @param email Email техника B.
   * @param password Пароль входа, по умолчанию TEST_PASSWORD.
   * @returns Код ошибки из тела ответа входа либо OK.
   */
  override async submitLogin(
    email: string,
    password = registrationData.readEnv('TEST_PASSWORD'),
  ): Promise<string> {
    await this.page.context().clearCookies();
    await this.openRoute(registrationData.routes.login);
    await this.fill(this.loginEmailInput, email, { sensitive: true });
    await this.fill(this.loginPasswordInput, password, { sensitive: true });
    await this.checkValue(this.loginEmailInput, email);
    await this.waitForClickDelay();
    const response = this.page.waitForResponse(
      (r: Response) => this.isRequest(r, registrationData.loginRequest),
      { timeout: portalData.pageLoadTimeoutMs },
    );
    await this.click(this.logInSubmitButton);
    const code =
      await test.step(`Дождаться ответа входа [путь=${registrationData.loginRequest.path}]`, async () =>
        this.readLoginCode(await response));
    if (code === registrationData.loginCodes.ok) await this.waitForRoute('/wp/');
    return code;
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN, если вход привёл на выбор портала, и дожидается
   * ухода с онбординга. Портал Customers не ожидается: у логина без аккаунта техника стенд после
   * "Access now" может оставить пустую страницу, а регистрация техника дальше открывает форму
   * "Fill in to complete the registration" по её адресу.
   */
  override async openTechnicianPortal(): Promise<void> {
    const { onboarding } = portalData.routes;
    if (!new URL(this.page.url()).pathname.startsWith(onboarding)) return;
    await test.step(`Дождаться выбора портала [ссылка=${this.storeLinks}]`, () =>
      this.storeLinks.first().waitFor({ timeout: portalData.pageLoadTimeoutMs }));
    await this.click(this.technicianAccessNowButton);
    await test.step(`Дождаться ухода с онбординга [путь=${onboarding}]`, () =>
      this.page.waitForURL((url) => !url.pathname.startsWith(onboarding), {
        timeout: portalData.pageLoadTimeoutMs,
        waitUntil: 'commit',
      }));
  }
}
