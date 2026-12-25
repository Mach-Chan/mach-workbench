// The real conversation module, with its private cache kept in the temporary sample folder.
import * as real from "../lib/conversation.mjs";
const appDir = process.env.MACH_DEMO_HOME;
export const readConversation = o => real.readConversation({ ...o, appDir });
export const rememberActive = o => real.rememberActive({ ...o, appDir });
