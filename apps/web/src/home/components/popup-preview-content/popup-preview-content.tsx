import { useEffect, useState } from 'react';
import { LibraryMode, PageCaptureView, PopupLayout, useWorkspace } from '@filecab/library';
import { READ_ONLY_REPOSITORY, SAMPLE_ENTRY, SAMPLE_PAGE } from './model-popup-preview-content';

/** Reads the sample page instead of a browser tab. */
function readSamplePage() {
  return Promise.resolve(SAMPLE_PAGE);
}

/** Does nothing. The preview has no other screens. */
function stay() {}

/** Shows the popup Page tab with the sample entry, without routes and without catalog requests. */
export function PopupPreviewContent() {
  const { register } = useWorkspace();
  const [title, setTitle] = useState('');

  useEffect(() => {
    register({
      scope: 'popup-preview',
      rows: [{ entry: SAMPLE_ENTRY, version: 'preview' }],
      repository: READ_ONLY_REPOSITORY,
    });
  }, [register]);

  return (
    <PopupLayout
      mode={LibraryMode.Page}
      fullPageUrl="/library/anime"
      onModeChange={stay}
      onSettings={stay}
      onBack={stay}
    >
      <PageCaptureView
        read={readSamplePage}
        catalog={false}
        title={title}
        onTitleChange={setTitle}
        onRead={(_category, pageTitle) => {
          if (pageTitle) setTitle(pageTitle);
        }}
        onCategoryChange={stay}
      />
    </PopupLayout>
  );
}
