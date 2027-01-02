import { storageService } from "#lib/services/storage.ts";

/**
 * Вибір шрифту. Типовий — системний (Segoe UI на Windows); Zakon вмикає
 * людина, і тоді на <html> стоїть `data-font="zakon"`.
 */
class FontState {
  zakon = $state(false);

  init(): void {
    this.zakon = storageService.get("font") === "zakon";
    this.apply();
  }

  choose(zakon: boolean): void {
    this.zakon = zakon;
    storageService.set("font", zakon ? "zakon" : "default");
    this.apply();
  }

  private apply(): void {
    if (typeof document === "undefined") return;
    if (this.zakon) document.documentElement.setAttribute("data-font", "zakon");
    else document.documentElement.removeAttribute("data-font");
  }
}

export const fontState = new FontState();

/**
 * Назва типового шрифту: перший наявний на пристрої з переліку `--font-main`
 * ('Segoe UI', Tahoma, Geneva, Verdana, sans-serif).
 */
export function defaultFontName(): string {
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Android/.test(agent)) return "Roboto";
  if (/iPhone|iPad/.test(agent)) return "Verdana";
  if (/Mac/.test(agent)) return "Tahoma";
  if (/Windows/.test(agent)) return "Segoe UI";
  return "Sans Serif";
}
