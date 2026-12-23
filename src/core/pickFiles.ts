/** The browser's file picker: `take` gets what was picked (nothing runs when it is cancelled). */
export interface PickFiles {
  /** `.html,.vm,image/*` */
  accept?: string;
  multiple?: boolean;
  /** A whole folder, its files. */
  folder?: boolean;
}

/** Held while its dialog is open, so it isn't collected before it answers. */
let open: HTMLInputElement | null = null;

export function pickFiles({ accept = '', multiple = false, folder = false }: PickFiles, take: (files: File[]) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = multiple || folder;
  if (folder) input.setAttribute('webkitdirectory', '');
  input.addEventListener('change', () => {
    if (open === input) open = null;
    const files = Array.from(input.files || []);
    if (files.length) take(files);
  });
  open = input;
  input.click();
}
