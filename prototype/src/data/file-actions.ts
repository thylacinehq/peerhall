/** Which actions a file's "..." menu offers. Pure, so the rule is testable: you delete only what you added. */

export type FileActionId = 'rename' | 'hide' | 'delete' | 'report';

export interface FileFacts {
  /** I added it: a device file, or the server says I uploaded it. */
  mine: boolean;
  /** On the server (others in the class can see it). */
  shared: boolean;
  /** A copy of the bytes lives on this device. */
  onDevice: boolean;
}

export function fileActions(f: FileFacts): FileActionId[] {
  if (!f.mine) return f.shared ? ['hide', 'report'] : ['hide'];
  // Renaming changes the device copy's name. A shared file's title lives on the server, with no way to change it yet.
  return [...(!f.shared && f.onDevice ? (['rename'] as const) : []), 'hide', 'delete'];
}

/** What the confirm sheet says. Plain about who loses the file. */
export function deleteCopy(title: string, f: Pick<FileFacts, 'shared'>) {
  return f.shared
    ? { title: `Delete '${title}'?`, body: `It is removed for everyone in your class and from Peerhall's storage. This cannot be undone.`, button: 'Delete file' }
    : { title: `Delete '${title}' from this device?`, body: 'It is only on this device, so it is gone for good. This cannot be undone.', button: 'Delete from this device' };
}
