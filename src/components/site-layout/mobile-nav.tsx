import type { FigNode } from "@bgub/fig";
import { usePopover } from "@bgub/fig-headless/popover";
import { useGT } from "gt-fig-tanstack-start";
import { NavigationControls } from "./navigation-controls";
import { NavigationLinks } from "./navigation-links";

export function MobileNav(): FigNode {
  const menu = usePopover({ id: "mobile-menu-popover" });
  const gt = useGT();

  const closeMenu = () => {
    menu.setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        class="site-mobile-menu-button inline-flex size-9 shrink-0 items-center justify-center bg-clip-padding text-sm font-medium transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-label={menu.open ? gt("Close menu") : gt("Open menu")}
        mix={menu.trigger()}
      >
        <span
          class={
            menu.open ? "icon-[lucide--x] size-5" : "icon-[lucide--menu] size-5"
          }
          aria-hidden="true"
        />
      </button>

      <div
        class="site-mobile-menu fixed inset-auto top-16 end-4 m-0 w-72 p-4 text-foreground"
        role="dialog"
        aria-label={gt("Navigation menu")}
        mix={menu.popover()}
      >
        <nav>
          <NavigationLinks
            class="flex flex-col gap-y-0.5"
            onNavigate={closeMenu}
          />
        </nav>

        <NavigationControls class="mt-3" />
      </div>
    </>
  );
}
