// The login page's sky follows the time in Addis Ababa.
export const PHASES = ['morning', 'day', 'evening', 'night'];

/** The hour (0-23) in Addis Ababa, which is UTC+3 all year. */
export const addisHour = (date = new Date()) => (date.getUTCHours() + 3) % 24;

export const phaseOf = (hour) => {
  if (hour >= 5 && hour < 9) return 'morning';
  if (hour >= 9 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19) return 'evening';
  return 'night';
};

/** Greeting for the real hour, in Amharic and English. */
export const greetingOf = (hour) => {
  if (hour >= 5 && hour < 12) return { am: 'እንደምን አደሩ', en: 'Good morning' };
  if (hour >= 12 && hour < 17) return { am: 'እንደምን ዋሉ', en: 'Good afternoon' };
  return { am: 'እንደምን አመሹ', en: 'Good evening' };
};
/** The greeting of the Genna design. */
export const GENNA_GREETING = { am: 'መልካም ገና', en: 'Happy Genna' };
