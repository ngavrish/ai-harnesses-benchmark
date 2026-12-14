import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ADMIN_GUEST_TECHNICIAN_SEARCH as data } from '../testdata/adminGuestTechnicianSearch.js';
import { GuestTechnicianActivationTipPage } from './GuestTechnicianActivationTipPage.w6.js';

/**
 * Гостевой техник кейса AA-901146-001 в отдельном браузерном контексте (Preconditions).
 * Регистрирует и подтверждает новый логин, нажимает "Access now" в блоке TECHNICIAN (гостевой аккаунт
 * техника), задаёт логину полное имя в "Login Information" и выходит. Форма "Fill in to complete the
 * registration" не отправляется, портал флит-менеджера не открывается.
 */
export class AdminGuestTechnicianSearchGuest extends GuestTechnicianActivationTipPage {
  /**
   * Связывает гостевого техника с браузерной страницей его контекста.
   * @param page Страница отдельного браузерного контекста.
   * @param standUrl Адрес стенда (WEB_BASE_URL).
   */
  constructor(page: Page, standUrl: string) {
    super(page, standUrl, 'cross');
  }

  /**
   * Находит пункт "Login info" меню пользователя.
   * @returns Локатор пункта меню.
   */
  get loginInfoMenuItem(): Locator {
    return this.page
      .locator('li.menu-list-item a')
      .filter({ hasText: data.texts.loginInfoMenuItem });
  }

  /**
   * Находит поле "Name" экрана "Login Information".
   * @returns Локатор поля.
   */
  get nameField(): Locator {
    return this.page.locator('app-textarea.name-field');
  }

  /**
   * Находит текст поля "Name" в режиме просмотра.
   * @returns Локатор текста.
   */
  get namePreview(): Locator {
    return this.nameField.locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит карандаш поля "Name".
   * @returns Локатор значка.
   */
  get namePencil(): Locator {
    return this.nameField.locator('img.textarea__content__controls-img');
  }

  /**
   * Находит поле ввода имени.
   * @returns Локатор поля ввода.
   */
  get nameInput(): Locator {
    return this.nameField.locator('input');
  }

  /**
   * Находит галочку подтверждения имени.
   * @returns Локатор кнопки.
   */
  get nameConfirmButton(): Locator {
    return this.nameField.locator('.textarea__content__field__actions__button-ok');
  }

  /**
   * Перебирает адреса кейса (повтор, -N) и оставляет авторизованным первый пригодный: подтверждённый
   * логин без аккаунтов техника и флит-менеджера (свободный регистрируется, неподтверждённый подтверждается).
   * @returns Email кейса, под которым выполнен вход.
   */
  override async selectCaseEmail(): Promise<string> {
    const info = test.info();
    const repeat = info.repeatEachIndex + info.retry * 100;
    for (let attempt = 1; attempt <= data.maxEmailAttempts; attempt++) {
      const email = data.buildEmail(repeat, attempt);
      this.email = email;
      let code = await this.submitLogin(email);
      if (code === data.loginCodes.unknownEmail) {
        await this.registerEmail(email);
        code = await this.submitLogin(email);
      }
      if (code === data.loginCodes.unconfirmed) {
        await this.confirmEmail(email);
        code = await this.submitLogin(email);
      }
      const roles = code === data.loginCodes.ok ? await this.readAccountRoles() : [];
      const skipReason =
        code !== data.loginCodes.ok
          ? `код входа ${code}`
          : roles.some(
                (role) => role === data.roles.technician || role.startsWith(data.roles.fleetPrefix),
              )
            ? `уже есть аккаунты ${roles.join(', ')}`
            : '';
      if (!skipReason) return email;
      test.info().annotations.push({
        type: 'prep',
        description: `Адрес кейса №${attempt} пропущен: ${skipReason}`,
      });
    }
    throw new Error(`Нет пригодного адреса кейса среди ${data.maxEmailAttempts} вариантов`);
  }

  /**
   * Preconditions: новый подтверждённый логин → "Access now" в TECHNICIAN (гостевой техник) →
   * "Got it!" подсказки 9dot → имя логина в "Login Information" → выход из аккаунта.
   * @returns Email гостевого техника кейса.
   */
  async prepareNamedGuest(): Promise<string> {
    this.email = await this.selectCaseEmail();
    if (new URL(this.page.url()).pathname.startsWith('/wp/onboarding'))
      await this.openTechnicianPortal();
    await this.checkAccountRole(data.roles.guest);
    await this.switchModeTip.or(this.activationTip).first().waitFor({
      timeout: data.pageLoadTimeoutMs,
    });
    if (await this.switchModeTip.isVisible()) {
      // Подсказка 9dot у нового логина закрывает правый верхний угол с меню пользователя.
      await this.waitForRenderDelay();
      await this.click(this.switchModeTipGotItButton);
      await this.waitFor(this.switchModeTip, 'hidden');
    }
    await this.saveLoginName(data.guestName);
    const roles = await this.readAccountRoles();
    if (roles.some((role) => role.startsWith(data.roles.fleetPrefix)))
      throw new Error(`У гостевого техника кейса есть аккаунт флит-менеджера: ${roles.join(', ')}`);
    test
      .info()
      .annotations.push({ type: 'prep', description: `Аккаунты логина: ${roles.join(', ')}` });
    await this.logOut();
    return this.email;
  }

  /**
   * Открывает "Login Information" из меню пользователя и сохраняет полное имя логина карандашом,
   * вводом и галочкой.
   * @param name Полное имя логина.
   */
  async saveLoginName(name: string): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.click(this.loginInfoMenuItem);
    await this.waitForRoute(data.routes.loginInfo);
    await this.waitFor(this.namePreview);
    await this.click(this.namePencil);
    await this.fill(this.nameInput, name);
    const saved = this.page.waitForResponse(
      (response: Response) =>
        new URL(response.url()).pathname === data.api.saveUser &&
        response.request().method() === 'POST',
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.click(this.nameConfirmButton);
    await test.step(`Дождаться сохранения имени [запрос=${data.api.saveUser}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Сохранение имени логина: HTTP ${response.status()}`);
      await this.nameInput.waitFor({ state: 'hidden', timeout: data.pageLoadTimeoutMs });
    });
    await this.checkText(this.namePreview, name);
  }
}
