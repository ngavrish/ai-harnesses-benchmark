import { expect as baseExpect, test, type Locator, type TestInfo } from '@playwright/test';

const failures = new WeakMap<TestInfo, Array<{ locator: Locator; message: string }>>();
/**
 * Сохраняет локатор и сообщение ошибки для диагностики текущего теста.
 * @param locator — Фактический локатор неудачной проверки.
 * @param message — Сообщение ошибки для сопоставления с результатом теста.
 */
function remember(locator: Locator, message: string) {
  const info = test.info();
  const entries = failures.get(info) ?? [];
  entries.push({ locator, message });
  failures.set(info, entries);
}

/**
 * Оборачивает механизм expect, сохраняя локаторы проваленных проверок, включая soft, not, configure и extend.
 * @param original — Исходный экземпляр expect Playwright.
 * @returns Совместимый expect с регистрацией проблемных локаторов.
 */
function instrumentExpect(original: typeof baseExpect): typeof baseExpect {
  return new Proxy(original, {
    /**
     * Создаёт проверку expect и перехватывает её методы, если проверяемый объект является локатором.
     * @param target — Исходная функция expect.
     * @param receiver — Получатель вызова функции.
     * @param args — Аргументы вызова expect.
     * @returns Проверка с диагностикой локатора либо исходная проверка обычного значения.
     */
    apply(target, receiver, args) {
      const assertion = Reflect.apply(target, receiver, args);
      const locator = args[0] as Locator | undefined;
      if (
        !locator ||
        typeof locator.boundingBox !== 'function' ||
        typeof locator.page !== 'function'
      )
        return assertion;
      /**
       * Перехватывает методы и вложенные модификаторы проверки для учёта обычных и мягких ошибок.
       * @param object — Объект методов проверки expect.
       * @returns Proxy с сохранением локатора при падении проверки.
       */
      const wrap = (object: object): object =>
        new Proxy(object, {
          /**
           * Оборачивает методы проверки и вложенные модификаторы, сохраняя ошибки и исходный локатор.
           * @param target — Объект проверки.
           * @param key — Запрошенное имя метода или модификатора.
           * @param receiver — Получатель обращения к свойству.
           * @returns Метод с учётом ошибок или исходное значение свойства.
           */
          get(target, key, receiver) {
            const value = Reflect.get(target, key, receiver);
            if (typeof value === 'object' && value !== null) return wrap(value);
            if (typeof value !== 'function') return value;
            return async (...parameters: unknown[]) => {
              const info = test.info();
              const count = info.errors.length;
              try {
                return await Reflect.apply(value, target, parameters);
              } catch (error) {
                remember(locator, error instanceof Error ? error.message : String(error));
                throw error;
              } finally {
                for (const error of info.errors.slice(count))
                  remember(locator, error.message ?? '');
              }
            };
          },
        });
      return wrap(assertion);
    },
    /**
     * Сохраняет диагностику локаторов при создании soft, configure и extend вариантов expect.
     * @param target — Исходная функция expect.
     * @param key — Запрошенное свойство expect.
     * @param receiver — Получатель обращения к свойству.
     * @returns Обёрнутый вариант expect или исходное свойство.
     */
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (key === 'soft') return instrumentExpect(value);
      if (key === 'configure' || key === 'extend')
        return (...args: unknown[]) => instrumentExpect(Reflect.apply(value, target, args));
      return value;
    },
  });
}
export const expect = instrumentExpect(baseExpect);

/**
 * Находит последний сохранённый локатор, ошибка которого присутствует в итоговом списке ошибок теста.
 * @param info — Метаданные завершившегося теста.
 * @returns Проблемный локатор или undefined при отсутствии соответствующей ошибки.
 */
export function getFailedLocator(info: TestInfo): Locator | undefined {
  return failures
    .get(info)
    ?.slice()
    .reverse()
    .find((entry) =>
      info.errors.some(
        (error) => error.message === entry.message || error.message === `Error: ${entry.message}`,
      ),
    )?.locator;
}
