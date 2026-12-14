export { isClosedDate, checkOpenDate, closedThroughDate } from './context.js';
import { lastDayOfMonth } from './lib/validate.js';
export function lastDayOf(month: string): string {
  return lastDayOfMonth(month);
}
