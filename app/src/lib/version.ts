import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

/** e.g. "Version 1.0.1 · update 01a2b603" or "Version 1.0.1 · built in": which code this phone runs. */
export function versionLabel(): string {
  const version = Constants.expoConfig?.version ?? '?';
  let source = '';
  try {
    if (Updates.updateId && !Updates.isEmbeddedLaunch) source = ` · update ${Updates.updateId.slice(0, 8)}`;
    else if (Updates.isEnabled) source = ' · built in';
  } catch {
    // web preview / tests: no updates module
  }
  return `Version ${version}${source}`;
}
