// A picked file -> the photo of a quote row, kept in the plugin's storage. One path for the calculator's table and the sheet preview.
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import { errorCode } from "./bridge";
import { failText } from "./hostError";
import { t } from "./i18n";
import { photoFromFile } from "./logoFile";
import { keepFile } from "./state/templates";

export const PHOTO_TYPES = "image/png,image/jpeg,image/webp";
/** The id of the kept photo, or null when it could not be read or kept: the user was told why. */
export async function keepPhoto(f: File): Promise<string | null> {
  try {
    const r = await photoFromFile(f);
    if (r.ok) return await keepFile("photo", r.logo);
    showToast({ title: t(`sheet.logoError.${r.error}`), tone: "error" });
  } catch (e) {
    showToast({ title: failText(t("design.saveFailed"), errorCode(e), "export"), tone: "error" });
  }
  return null;
}
