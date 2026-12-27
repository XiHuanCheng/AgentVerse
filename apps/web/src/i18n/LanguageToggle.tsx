"use client";

import { useLocale } from "./locale-context";

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { locale, toggleLocale, t } = useLocale();
  // Button shows the *current* language; click switches to the other.
  const currentShort =
    locale === "zh-CN"
      ? t("language.chineseShort")
      : t("language.englishShort");
  const nextLabel =
    locale === "zh-CN"
      ? t("language.switchToEnglish")
      : t("language.switchToChinese");

  return (
    <button
      type="button"
      onClick={toggleLocale}
      title={nextLabel}
      aria-label={nextLabel}
      data-locale={locale}
      className={
        compact
          ? "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f3ece6]/85 text-[11px] font-medium text-[#6e6660] ring-1 ring-inset ring-[#e8ddd5]/80 transition-colors hover:bg-[#ffecde] hover:text-[#a83709] hover:ring-[#f2cdb4]"
          : "flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-[8px] bg-[#f3ece6]/85 px-2 text-[11px] font-medium text-[#6e6660] ring-1 ring-inset ring-[#e8ddd5]/80 transition-colors hover:bg-[#ffecde] hover:text-[#a83709] hover:ring-[#f2cdb4]"
      }
    >
      {currentShort}
    </button>
  );
}
