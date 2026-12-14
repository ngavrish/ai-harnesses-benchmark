import type { MobileSlot } from '../config.js';

/**
 * Выбирает отдельное устройство Appium для параллельного процесса Playwright.
 * @param slots - Список настроенных мобильных устройств.
 * @param parallelIndex - Индекс параллельного процесса Playwright.
 * @param offset - Смещение индекса в списке устройств.
 * @returns Конфигурацию выделенного устройства; при отсутствии выбрасывает ошибку.
 */
export function selectMobileSlot(
  slots: readonly MobileSlot[],
  parallelIndex: number,
  offset = 0,
): MobileSlot {
  const index = parallelIndex + offset;
  if (!Number.isInteger(index) || index < 0) {
    throw new Error(`Invalid mobile slot index: ${index}`);
  }
  const slot = slots[index];
  if (!slot) {
    throw new Error(
      `No mobile slot for worker ${parallelIndex} (offset ${offset}); ` +
        `configured ${slots.length} slot(s). Reduce workers or add devices.`,
    );
  }
  return slot;
}
