// The texts the page carries: English, which is also what it shows until another language arrives, and instead of a missing text.
// The build replaces this file with its plain data (vite.config.ts), so the other column of messages.ts never enters the page.
import { column } from "./messages.ts";

export default column(0);
