import type { OuiIconData } from "@orca-plugins/ui-foundation/src/components";

/* What a row of the quote is, drawn on the foundation's grid (24 px, 2 px stroke, round caps, no fills). */
/** A loose part: one jigsaw piece. */
export const partIcon: OuiIconData = [["path", { d: "M5 7h2.7a2.5 2.5 0 1 1 4.6 0H15a2 2 0 0 1 2 2v2.7a2.5 2.5 0 1 1 0 4.6V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" }]];
/** A product: pieces fitted together into one. */
export const productIcon: OuiIconData = [["rect", { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ["path", { d: "M11 3v6.7a2.5 2.5 0 1 1 0 4.6V21" }]];
