import { test, type Locator, type Response } from '@playwright/test';
import { SWITCH_MODE_TIP_HIDDEN as data } from '../testdata/switchModeTipHidden.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { TechnicianReloginPage } from './TechnicianReloginPage.w6-1.js';

type SwitchModeTipHiddenFixtures = Parameters<
  Parameters<typeof import('../testdata/switchModeTipHiddenFixtures.w6.js').test>[2]
>[0];

/**
 * Страница входа и портал техника кейса AA-900082-001.
 * Preconditions готовят нового подтверждённого техника (регистрация, письмо подтверждения по IMAP, "Access now"
 * в TECHNICIAN, форма "Fill in to complete the registration") с IsSwitchModeTipHidden = 0 и выходят через меню
 * пользователя, не закрывая подсказку; сценарий входит, проверяет тултип у кнопки 9dot, закрывает его "Got it!"
 * и читает флаг; Cleanup выходит из аккаунта и удаляет письма подтверждения.
 */
export class SwitchModeTipHiddenPage extends TechnicianReloginPage {
  /**
   * Построитель адресов техника кейса по номеру попытки с учётом номера повтора теста.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    const info = test.info();
    const repeat = info.repeatEachIndex + info.retry * 100;
    return (attempt) => data.buildEmail(repeat, attempt);
  }

  /**
   * Данные страницы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.form;
  }

  /**
   * Находит тултип подсказки переключения порталов в компоненте переключателя порталов верхнего меню.
   * @returns Локатор тултипа.
   */
  get switchModeTip(): Locator {
    return this.page.locator('app-switch-portal app-switch-portal-tip app-hint-popover');
  }

  /**
   * Находит текст тултипа подсказки переключения порталов.
   * @returns Локатор текста.
   */
  get switchModeTipText(): Locator {
    return this.switchModeTip.locator('.hint-content__text');
  }

  /**
   * Находит кнопку "Got it!" тултипа подсказки переключения порталов.
   * @returns Локатор кнопки.
   */
  get switchModeTipGotItButton(): Locator {
    return this.switchModeTip.locator('app-button').filter({ hasText: data.texts.gotIt });
  }

  /**
   * Находит иконку кнопки 9dot в верхнем меню.
   * @returns Локатор иконки.
   */
  get nineDotIcon(): Locator {
    return this.page.locator(
      '.main-navbar app-switch-portal .switch-portal-toggle img.switch-portal-toggle__icon',
    );
  }

  /**
   * Preconditions: новый подтверждённый техник кейса с IsSwitchModeTipHidden = 0 выбрал портал техника
   * и вышел из аккаунта через меню пользователя; открыта страница "LOG IN TO EZ LYNK".
   */
  override async prepareCase(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
    await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
    const flag = await this.readSwitchModeTipHidden();
    if (flag !== data.flag.shown)
      throw new Error(`Preconditions: IsSwitchModeTipHidden нового техника = ${flag}, нужно 0`);
    await this.logOutKeepingTip();
    await this.loginEmailInput.waitFor({ timeout: data.pageLoadTimeoutMs });
  }

  /**
   * Выходит из аккаунта через меню пользователя, не нажимая "Got it!" (иначе флаг станет 1),
   * и дожидается страницы входа; cookie SignHistory сохраняет выбранный портал.
   */
  async logOutKeepingTip(): Promise<void> {
    await this.click(this.userMenuHeader);
    await this.click(this.logOutMenuItem);
    await test.step(`Дождаться страницы входа [путь=${data.routes.login}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.login), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Читает IsSwitchModeTipHidden пользователя через UI: заново открывает текущую страницу портала
   * и берёт флаг из ответа GET /api/web-application/operation/switch-mode-tip, который приложение
   * отправляет при загрузке портала, чтобы решить, показывать ли тултип.
   * @returns 1, если подсказка скрыта, иначе 0.
   */
  async readSwitchModeTipHidden(): Promise<number> {
    return test.step(`Прочитать флаг IsSwitchModeTipHidden [ответ=${data.tipStateRequest.path}]`, async () => {
      const url = this.page.url();
      let lastError: unknown;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          // Ждать ответ только после ухода со старой страницы: тело её запроса теряется при переходе.
          await this.page.goto(url, { waitUntil: 'commit', timeout: data.pageLoadTimeoutMs });
          const hidden = await this.page
            .waitForResponse((r: Response) => this.isRequest(r, data.tipStateRequest), {
              timeout: data.pageLoadTimeoutMs,
            })
            .then(async (response) => {
              if (!response.ok())
                throw new Error(`GET ${data.tipStateRequest.path}: HTTP ${response.status()}`);
              return ((await response.json()) as { state?: boolean }).state;
            });
          await this.globalLoading.waitFor({ state: 'detached', timeout: data.pageLoadTimeoutMs });
          return hidden ? data.flag.hidden : data.flag.shown;
        } catch (error) {
          lastError = error;
        }
      }
      throw new Error(`Флаг IsSwitchModeTipHidden не прочитан: ${String(lastError)}`);
    });
  }

  /**
   * Проверяет, что тултип расположен непосредственно под кнопкой 9dot: верх тултипа — у нижнего края
   * кнопки, кнопка по горизонтали над тултипом.
   * @param tip Локатор тултипа.
   * @param button Локатор кнопки 9dot.
   * @param expectedResult Текст ожидаемого результата для шага проверки.
   */
  checkTipBelowButton(tip: Locator, button: Locator, expectedResult?: string): Promise<void> {
    return this.verify(
      `Проверить положение тултипа под кнопкой [тултип=${tip}, кнопка=${button}, зазор_px=${data.tipGapPx}]`,
      async () => {
        const tipBox = await tip.boundingBox();
        const buttonBox = await button.boundingBox();
        if (!tipBox || !buttonBox) throw new Error('Тултип или кнопка 9dot не отрисованы');
        const buttonBottom = buttonBox.y + buttonBox.height;
        const buttonCenter = buttonBox.x + buttonBox.width / 2;
        expect(tipBox.y, 'Верх тултипа ниже кнопки 9dot').toBeGreaterThanOrEqual(buttonBottom - 1);
        expect(tipBox.y - buttonBottom, 'Зазор между кнопкой 9dot и тултипом').toBeLessThanOrEqual(
          data.tipGapPx,
        );
        expect(buttonCenter, 'Центр кнопки 9dot правее левого края тултипа').toBeGreaterThan(
          tipBox.x,
        );
        expect(buttonCenter, 'Центр кнопки 9dot левее правого края тултипа').toBeLessThan(
          tipBox.x + tipBox.width,
        );
      },
      expectedResult,
    );
  }

  /**
   * Шаг 4: нажимает "Got it!" и дожидается ответа запроса скрытия подсказки.
   * @returns Ответ POST switch-mode-tip/hide.
   */
  async confirmSwitchModeTip(): Promise<Response> {
    const hideResponse = this.waitForResponse(this.page, (r: Response) =>
      this.isRequest(r, data.hideTipRequest),
    );
    await this.click(this.switchModeTipGotItButton);
    return hideResponse;
  }

  /**
   * Сценарий AA-900082-001: техник с IsSwitchModeTipHidden = 0 после входа видит тултип
   * "You can switch between applications here." у кнопки 9dot; "Got it!" закрывает тултип и ставит флаг 1.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSwitchModeTipHidden({
    switchModeTipHiddenPage: tipPage,
    expectedResult,
  }: SwitchModeTipHiddenFixtures): Promise<void> {
    // Шаги 1–2: ввести Email и пароль на странице "LOG IN TO EZ LYNK".
    await tipPage.fill(tipPage.loginEmailInput, tipPage.email, { sensitive: true });
    await tipPage.fill(tipPage.loginPasswordInput, data.readEnv('TEST_PASSWORD'), {
      sensitive: true,
    });
    // Шаг 3: нажать "Log in".
    await tipPage.submitRelogin();
    await tipPage.checkVisibility(tipPage.switchModeTip, data.expected.tipShown);
    await tipPage.checkText(tipPage.switchModeTipText, data.texts.tip, data.expected.tipShown);
    await tipPage.checkAttribute(
      tipPage.nineDotIcon,
      'src',
      data.nineDotIcon,
      {},
      data.expected.tipPointsTo9dot,
    );
    await tipPage.checkClass(
      tipPage.switchModeTip,
      data.tipArrowClass,
      data.expected.tipPointsTo9dot,
    );
    await tipPage.checkTipBelowButton(
      tipPage.switchModeTip,
      tipPage.switchPortalToggle,
      data.expected.tipPointsTo9dot,
    );
    // Шаг 4: нажать "Got it!".
    const hideResponse = await tipPage.confirmSwitchModeTip();
    await tipPage.checkElementCount(tipPage.switchModeTip, 0, data.expected.tipClosed);
    // Шаг 5: запросить IsSwitchModeTipHidden для логина техника.
    await tipPage.checkEqual(
      hideResponse.ok(),
      true,
      `Успешность ${data.hideTipRequest.method} ${data.hideTipRequest.path}`,
    );
    await tipPage.checkEqual(
      await tipPage.readSwitchModeTipHidden(),
      data.flag.hidden,
      'IsSwitchModeTipHidden логина техника',
      expectedResult,
    );
  }
}
