<Flex direction="column" gap="12" margin-top="20">
  <GefSectionHeader title="Text editor" description="Open a UTF-8 file or save a document to a new path. Save or discard edits before opening another document." />
  <GefInput placeholder="Full file path" [value]="path.get()" (valueChange)="path.set($event)" />
  <Flex direction="row" gap="8">
    <GefButton label="Open file" (clicked)="open()" />
    <GefButton label="Save file" (clicked)="save()" />
    <GefButton label="New document" (clicked)="create()" />
    <GefButton label="Discard text changes" [disabled]="!dirty" (clicked)="discard()" />
  </Flex>
  <GefLabel [text]="openedPath.get() || 'Untitled document'" />
  <GtkScrolledWindow [min-content-height]="320" hexpand="true" vexpand="true">
    <GefTextArea [value]="text.get()" (valueChange)="text.set($event)" />
  </GtkScrolledWindow>
  <GefLabel [text]="dirty ? 'Unsaved text changes' : 'No unsaved text changes'" />
  <GefLabel [text]="summary" />
  <GefLabel [text]="status.get()" />
</Flex>
