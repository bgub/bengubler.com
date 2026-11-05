import { useMenu } from "@bgub/fig-headless/menu";
import { msg, useGT, useMessages } from "gt-fig-tanstack-start";
import { type Theme, useTheme } from "@/components/theme-provider";

const themeOptions: Array<{
  icon: string;
  label: string;
  value: Theme;
}> = [
  { value: "light", label: msg("Light"), icon: "icon-[lucide--sun]" },
  { value: "dark", label: msg("Dark"), icon: "icon-[lucide--moon]" },
  { value: "system", label: msg("System"), icon: "icon-[lucide--monitor]" },
];

export function ThemeToggle() {
  const { setTheme, theme } = useTheme();
  const menu = useMenu<Theme>({ onSelect: setTheme });
  const gt = useGT();
  const m = useMessages();

  return (
    <div class="theme-picker relative shrink-0">
      <button
        type="button"
        mix={menu.trigger()}
        class="theme-picker-trigger inline-flex size-9 items-center justify-center border border-border text-foreground transition-colors hover:bg-muted"
        aria-label={gt("Theme")}
      >
        {themeOptions.map((option) => (
          <span
            key={option.value}
            data-theme-icon={option.value}
            class={`${option.icon} size-[1.05rem]`}
            aria-hidden="true"
          />
        ))}
      </button>

      <div
        mix={menu.menu()}
        aria-label={gt("Theme")}
        class="theme-picker-menu fixed m-0 w-36 border border-border bg-background p-1 text-foreground shadow-lg"
      >
        {themeOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            class={`theme-picker-option flex w-full items-center gap-2 px-2.5 py-2 text-start font-serif text-xs transition-colors ${theme === option.value ? "theme-picker-option-active" : ""}`}
            mix={menu.radioItem(option.value, {
              checked: theme === option.value,
              closeOnSelect: true,
            })}
          >
            <span class={`${option.icon} size-3.5`} aria-hidden="true" />
            {m(option.label)}
          </button>
        ))}
      </div>
    </div>
  );
}
