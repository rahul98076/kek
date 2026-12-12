type UnsavedCheck = () => boolean;

const unsavedChecks = new Set<UnsavedCheck>();

export const registerUnsavedCheck = (check: UnsavedCheck): (() => void) => {
  unsavedChecks.add(check);

  return () => {
    unsavedChecks.delete(check);
  };
};

export const hasUnsavedChanges = (): boolean => {
  for (const check of unsavedChecks) {
    if (check()) {
      return true;
    }
  }

  return false;
};
