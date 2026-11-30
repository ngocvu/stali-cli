import { useInput } from "ink";

export function useBackNav(onBack?: () => void, letter = true): void {
  useInput((input, key) => {
    if (!onBack) return;
    if (key.escape) {
      onBack();
      return;
    }
    if (letter && (input === "b" || input === "B") && !key.ctrl && !key.meta) {
      onBack();
    }
  });
}
