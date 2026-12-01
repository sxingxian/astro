import { zhApp } from "./app.ts";
import { zhEmail } from "./email.ts";
import { zhLanding } from "./landing.ts";

export { zhApp, zhEmail, zhLanding };

/** Chinese defaults for every landing, app and email key (legal pages stay English until the lawyer approves). */
export const zh: Readonly<Record<string, string>> = { ...zhLanding, ...zhApp, ...zhEmail };
