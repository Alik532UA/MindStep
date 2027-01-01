import { storageService } from "#lib/services/storage.ts";

/**
 * Вибір шрифту. Типовий — Zakon: він стоїть у CSS без жодного атрибута, а
 * відмова — `data-font="previous"` на <html>.
 */
class FontState {
  zakon = $state(true);

  init(): void {
    this.zakon = storageService.get("font") !== "previous";
    this.apply();
  }

  choose(zakon: boolean): void {
    this.zakon = zakon;
    storageService.set("font", zakon ? "zakon" : "previous");
    this.apply();
  }

  private apply(): void {
    if (typeof document === "undefined") return;
    if (this.zakon) document.documentElement.removeAttribute("data-font");
    else document.documentElement.setAttribute("data-font", "previous");
  }
}

export const fontState = new FontState();
