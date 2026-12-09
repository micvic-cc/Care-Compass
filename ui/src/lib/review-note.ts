/**
 * One note from the local comment mode: what the reviewer wrote and where
 * on the page they clicked.
 */
export type ReviewNote = {
  note: string;
  screen: string;
  element: string;
  text: string;
  path: string;
  viewport: string;
};
