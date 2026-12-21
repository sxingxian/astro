import type { app } from "../app.ts";
import { zhApp1 } from "./app-1.ts";
import { zhApp2 } from "./app-2.ts";
import { zhApp3 } from "./app-3.ts";
import { zhApp4 } from "./app-4.ts";
import { zhApp5 } from "./app-5.ts";
import { zhApp6 } from "./app-6.ts";
import { zhApp7 } from "./app-7.ts";
import { zhApp8 } from "./app-8.ts";
import { zhApp9 } from "./app-9.ts";
import { zhApp10 } from "./app-10.ts";
import { zhApp11 } from "./app-11.ts";
import { zhApp12 } from "./app-12.ts";
import { zhApp13 } from "./app-13.ts";
import { zhApp14 } from "./app-14.ts";
import { zhApp15 } from "./app-15.ts";
import { zhApp16 } from "./app-16.ts";

/** The app in Simplified Chinese. Drafted for the owner's review; a test checks every key is here. */
export const zhApp = { ...zhApp1, ...zhApp2, ...zhApp3, ...zhApp4, ...zhApp5, ...zhApp6, ...zhApp7, ...zhApp8, ...zhApp9, ...zhApp10, ...zhApp11, ...zhApp12, ...zhApp13, ...zhApp14, ...zhApp15, ...zhApp16 } as Record<keyof typeof app, string>;
