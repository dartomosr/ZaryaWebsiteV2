import { StatusPage } from '../../../shared/ui/status-page/StatusPage.jsx';

/** @param {{ title: string, message: string }} props */
export function SectionPlaceholderPage({ title, message }) {
  return (
    <StatusPage
      title={title}
      message={message}
    />
  );
}
