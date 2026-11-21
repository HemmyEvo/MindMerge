import { ChecksScreen } from './TestCheckView';

/** Bug Check route: the Test Check screen with the Bug Check tab selected first. No resolver call. */
export default function BugCheckView() {
  return <ChecksScreen initialTab="bug" />;
}
