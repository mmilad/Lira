// module f3_expressions
export interface Note {
  title: string;
}

export function readTitle(note: Note): string {
  return note.title;
}
