/**
 * Selects what happens to the device library when another account signs in. `replace` deletes
 * the device entries and loads the account library. `merge` keeps the active device entries as
 * new entries of the account and loads the account library.
 */
export type AccountSwitch = 'replace' | 'merge';
